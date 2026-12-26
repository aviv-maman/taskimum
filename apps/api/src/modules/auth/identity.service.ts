import type { AuthKeys } from "../../config/env.ts";
import { requestBudget, statementFailure } from "../../db/request.ts";
import { type Budget, repository } from "./auth.repository.ts";
import { AuthUnavailable, Throttled } from "./auth.service.ts";
import {
  changeAddress,
  deadline,
  insertVerification,
  lockAccounting,
  lockAllSessions,
  lockVerification,
} from "./identity.repository.ts";
import {
  addressDigest,
  type Binding,
  type IdentityProof,
  identityDigest,
  matchesIdentity,
  type StoredIdentity,
  sameBinding,
} from "./identity-otp.ts";
import { identifier, newCode } from "./otp.ts";
import {
  type IssuedCodes,
  invalidateCodes,
  issueCodes,
  lockCodes,
  lockOwner,
} from "./recovery.repository.ts";
import { matchCode } from "./recovery-codes.ts";
import { registrationStore } from "./registration.repository.ts";
import {
  connectionId,
  lockAccount,
  lockSessions,
  revokeAccount,
  type SessionDatabase,
  sessionTiming,
} from "./session.repository.ts";
import { requireFresh, type SessionContext, SessionRejected } from "./session-guard.ts";

type IdentityMessage = {
  code: string;
  email: string;
  kind: "account-recovery" | "email-change-current" | "email-change-new" | "owner-recovery";
  validUntil: number;
};

type IdentityResult = { recovery: IssuedCodes | null; userId: string };

export type IdentityService = {
  finish: (
    flow: FinalFlow,
    code: string,
    initialBudget: Budget,
    confirmOwner?: () => Promise<boolean>,
  ) => Promise<IdentityResult | undefined>;
  issue: (
    flow: Flow,
    budget: Budget,
    currentCode?: string,
  ) => Promise<IdentityMessage | null | undefined>;
};

type Change = {
  kind: "email-change-current" | "email-change-new";
  session: SessionContext;
  ip: string;
};
type Recovery = { kind: "account-recovery"; email: string; recoveryCode: string; ip: string };
type Owner = { kind: "owner-recovery"; email: string; ip: null };
export type Flow = (Change | Recovery | Owner) & { replacementEmail: string };
type FinalFlow = Flow & { kind: "account-recovery" | "email-change-new" | "owner-recovery" };
type Transaction = Parameters<Budget["beforeStatement"]>[0];

const original = (flow: Flow): string => ("session" in flow ? flow.session.email : flow.email);

const destination = (flow: Flow): string =>
  flow.kind === "email-change-current" ? original(flow) : flow.replacementEmail;

async function inspect(
  tx: Transaction,
  budget: Budget,
  flow: Flow,
  final = false,
): Promise<{ binding: Binding; owner: boolean } | undefined> {
  const email = original(flow);
  const store = repository(tx, budget);
  const ownerId = await lockOwner(tx, budget);
  const account = await store.account(email);
  const user = await lockAccount(
    tx,
    account?.userId ?? "00000000-0000-0000-0000-000000000000",
    budget,
  );
  const owner = user?.id === ownerId;
  if (user && owner !== user.owner) throw new Error("Inconsistent ownership");
  const session = "session" in flow ? flow.session : null;
  if (
    session &&
    (!user?.emailVerified ||
      user.email !== session.email ||
      user.id !== session.userId ||
      user.authVersion !== session.authVersion)
  )
    throw new SessionRejected();
  if (final && user) await lockAllSessions(tx, budget, user.id);
  else if (session) await lockInitiator(tx, session, budget);
  let recoveryCodeId: string | null = null;
  if (flow.kind === "account-recovery") {
    const eligible = user?.emailVerified && !owner && user.email === email;
    const rows = await lockCodes(
      tx,
      eligible ? user.id : "00000000-0000-0000-0000-000000000000",
      budget,
    );
    recoveryCodeId = matchCode(flow.recoveryCode, eligible ? user.id : undefined, rows) ?? null;
  } else if (final && user) await lockCodes(tx, user.id, budget);
  if (session) {
    const [sample] = await sessionTiming(tx, session.userId, [session.sessionId], budget);
    if (!sample) throw new SessionRejected();
    requireFresh(sample.fresh);
  }
  const occupied = await store.account(flow.replacementEmail);
  if (
    !user ||
    user.email !== email ||
    email === flow.replacementEmail ||
    occupied ||
    (flow.kind === "owner-recovery" && !owner) ||
    (flow.kind === "account-recovery" && !recoveryCodeId)
  )
    return;
  const binding: Binding = {
    addressChangeDigest: addressDigest(email, flow.replacementEmail),
    authVersion: user.authVersion,
    initiatingSessionId: session?.sessionId ?? null,
    recoveryCodeId,
    userId: user.id,
  };

  return { binding, owner };
}

async function lockInitiator(
  tx: Transaction,
  session: SessionContext,
  budget: Budget,
): Promise<void> {
  const [row] = await lockSessions(tx, session.userId, [session.sessionId], budget);
  if (!row) throw new SessionRejected();
  requireFresh(row.fresh);
}

export function createIdentityService(
  db: SessionDatabase,
  { OTP_HMAC_SECRET: secret, OTP_RATE_LIMIT_SECRET: limits }: AuthKeys,
): IdentityService {
  async function transaction<T>(
    budget: Budget,
    operation: (tx: Transaction) => Promise<T>,
  ): Promise<T> {
    let committing = false;
    try {
      budget.check();
      const result = await db.transaction(
        async (tx) => {
          const result = await operation(tx);
          budget.check();
          committing = true;

          return result;
        },
        { isolationLevel: "read committed" },
      );
      budget.check();

      return result;
    } catch (error) {
      if (error instanceof SessionRejected || error instanceof Throttled) throw error;
      throw new AuthUnavailable(committing && statementFailure(error) !== "aborted");
    }
  }

  async function prepare(
    tx: Transaction,
    budget: Budget,
    flow: Flow,
    issuing: boolean,
  ): Promise<{
    account: Awaited<ReturnType<typeof inspect>>;
    address: { id: string; key: Buffer };
    client: { id: string; key: Buffer } | undefined;
    previous: StoredIdentity | undefined;
    store: ReturnType<typeof repository>;
    target: string;
  }> {
    const email = destination(flow);
    const saved = flow.kind === "account-recovery";
    const cli = flow.kind === "owner-recovery";
    const row = await lockAccounting(
      tx,
      budget,
      limits,
      [email],
      saved ? flow : undefined,
      issuing || cli ? flow : undefined,
    );
    const store = repository(tx, budget);
    const address = row(email);
    const client = cli ? row("owner_cli") : issuing ? row("ip") : undefined;
    const target = identifier(email, flow.kind);
    const previous = await lockVerification(tx, budget, target, flow.kind);
    const otp = await store.window(
      address.id,
      issuing ? client?.id : undefined,
      cli ? client?.id : undefined,
    );
    const recovery = saved
      ? await store.window(row("recovery_email").id, row("recovery_ip").id)
      : undefined;
    const wait = Math.max(otp.wait, recovery?.wait ?? 0);
    if (wait) throw new Throttled(wait);
    if (recovery)
      await store.chargeRequests(
        row("recovery_email").id,
        row("recovery_ip").id,
        recovery.stamp,
        null,
      );
    const account = await inspect(tx, budget, flow);

    return { account, address, client, previous, store, target };
  }

  async function issue(
    flow: Flow,
    budget: Budget,
    currentCode?: string,
  ): Promise<IdentityMessage | null | undefined> {
    const handoff =
      flow.kind === "email-change-new" && currentCode !== undefined
        ? await consume({ ...flow, kind: "email-change-current" }, currentCode, budget)
        : undefined;
    if (currentCode !== undefined && !handoff) return null;

    return transaction(budget, async (tx) => {
      const { address, client, store, target, account, previous } = await prepare(
        tx,
        budget,
        flow,
        true,
      );
      if (!client) throw new Error("Missing request scope");
      const binding = account?.binding;
      const prior = handoff ?? previous;
      const same = prior && binding && sameBinding(prior, binding);
      if (flow.kind === "email-change-new" && !same) return null;
      const start = performance.now();
      const { stamp, id, wait } = await store.window(address.id, client.id);
      if (wait) throw new Throttled(wait);
      let end = await deadline(
        tx,
        budget,
        stamp,
        binding?.initiatingSessionId ?? null,
        same ? prior?.authorizationExpiresAt : undefined,
      );
      if (!end) {
        if (flow.kind === "email-change-new") return null;
        end = await deadline(tx, budget, stamp, binding?.initiatingSessionId ?? null);
      }
      if (previous) await store.remove(previous.id);
      await store.chargeRequests(address.id, client.id, stamp);
      if (!binding || !end) return;
      const { validMs, ...authorization } = end;
      const proof = { ...binding, ...authorization, id, identifier: target, kind: flow.kind };
      let code: string;
      do {
        code = newCode(secret, undefined);
      } while (previous && matchesIdentity(secret, previous, code));
      await insertVerification(
        tx,
        budget,
        { ...proof, codeDigest: identityDigest(secret, proof, code) },
        stamp,
      );

      return { code, email: destination(flow), kind: flow.kind, validUntil: start + validMs };
    });
  }

  async function consume(
    flow: Flow,
    code: string,
    budget: Budget,
  ): Promise<IdentityProof | undefined> {
    return transaction(budget, async (tx) => {
      const { address, client, store, account, previous } = await prepare(tx, budget, flow, false);
      const { stamp, wait } = await store.window(address.id, undefined, client?.id);
      if (wait) throw new Throttled(wait);
      if (
        previous &&
        matchesIdentity(secret, previous, code) &&
        (await store.consume(previous.id))
      ) {
        if (account && sameBinding(previous, account.binding)) return previous;

        return;
      }
      await store.chargeFailure(address.id, stamp, previous?.id);
      if (client) await store.chargeFailure(client.id, stamp, undefined);

      return;
    });
  }

  async function finish(
    flow: FinalFlow,
    code: string,
    initialBudget: Budget,
    confirmOwner?: () => Promise<boolean>,
  ): Promise<IdentityResult | undefined> {
    const proof = await consume(flow, code, initialBudget);
    if (!proof) return;
    if (flow.kind === "owner-recovery" && !(await confirmOwner?.())) return;
    const budget =
      flow.kind === "owner-recovery" ? requestBudget(initialBudget.signal, 0) : initialBudget;
    const email = original(flow);
    const replacement = flow.replacementEmail;
    let pid: number | undefined;
    try {
      return await transaction(budget, async (tx) => {
        const row = await lockAccounting(tx, budget, limits, [email, replacement]);
        const account = await inspect(tx, budget, flow, true);
        if (!account || !sameBinding(proof, account.binding)) return;
        pid = await connectionId(tx, budget);
        if (
          !(await changeAddress(
            tx,
            budget,
            proof.userId,
            email,
            replacement,
            proof.authorizationExpiresAt,
          ))
        )
          return;
        const store = registrationStore(tx, budget);
        await store.clearMarker(row(email).key);
        await store.clearMarker(row(replacement).key);
        await revokeAccount(tx, proof.userId, budget);
        await invalidateCodes(tx, proof.userId, budget);
        const recovery = account.owner ? null : await issueCodes(tx, proof.userId, budget);

        return { recovery, userId: proof.userId };
      });
    } catch (error) {
      if (error instanceof AuthUnavailable && error.uncertain && pid !== undefined) {
        const pool = db.$client;
        await budget.reconcile(
          pool,
          pid,
          pool`select 1 from users where id=${proof.userId} and email=${replacement} and email_verified and auth_version=${(proof.authVersion + 1n).toString()}::bigint`,
        );
      }
      throw error;
    }
  }

  return { finish, issue };
}
