"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { cleanupPath } from "@/lib/api/session-paths";
import { signOut, signOutAll } from "./actions";
import { broadcast, confirmBrowser, Private, reset, useBrowserSession } from "./browser-session";
import { useCompletion } from "./completion-state";
import { Notice, Panel } from "./form";

export function Unavailable() {
  const t = useTranslations("Auth");
  return (
    <Panel title={t("unavailable")}>
      <Button label={t("retry")} onClick={() => location.reload()} />
    </Panel>
  );
}

export function Boundary({
  session,
  children,
  serverTime = 0,
  verifyWorkspace = false,
}: {
  session: Session | null;
  children: ReactNode;
  serverTime?: number;
  verifyWorkspace?: boolean;
}) {
  const { container, hidden, ready } = useBrowserSession(session, serverTime, verifyWorkspace);
  return (
    <Private value={session}>
      {hidden ? <Unavailable /> : null}
      <div ref={container} className="auth-boundary" hidden={hidden}>
        {ready ? children : null}
      </div>
    </Private>
  );
}

export function Exit({ all = false, dirty = false }: { all?: boolean; dirty?: boolean }) {
  const t = useTranslations("Auth");
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const show = useCompletion();
  const label = all ? t("all") : t("signOut");

  async function leave() {
    if (pending) return;
    if (!confirm && (all || dirty)) {
      setConfirm(true);
      return;
    }
    setPending(true);
    reset();
    try {
      const result = await (all ? signOutAll : signOut)({ confirmed: true });
      if (!result.ok && (result.status === 403 || result.status === 400)) {
        setMessage(t("outFailed"));
        return;
      }
      broadcast("sign-out");
      if (!(await confirmBrowser())) {
        location.reload();
        return;
      }
      if (result.ok) location.replace("/sign-in");
      else
        show({
          kind: all
            ? "allUnknown"
            : result.code === "SESSION_STILL_ACTIVE"
              ? "outActive"
              : "outUnknown",
        });
    } catch {
      // Proxy can reject an ambiguous cookie before the action reaches the server.
      const cleanup = await fetch(cleanupPath, {
        body: JSON.stringify({ confirmed: true }),
        headers: { "content-type": "application/json", "x-taskimum-action": "sign-out" },
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }).catch(() => undefined);
      if (!(await confirmBrowser())) setMessage(t("outFailed"));
      else if (cleanup?.ok) {
        broadcast("sign-out");
        show({ kind: all ? "allUnknown" : "outUnknown" });
      } else location.replace("/sign-in");
    } finally {
      setPending(false);
    }
  }
  return (
    <VStack gap={2}>
      {confirm ? (
        <Text as="p">
          {t("confirmSignOut")} {dirty ? t("unsaved") : ""} {t("tabs")}
        </Text>
      ) : null}
      {!confirm ? <Text as="p">{t("tabs")}</Text> : null}
      <HStack gap={2} wrap="wrap">
        <Button isLoading={pending} label={label} onClick={leave} />
        {confirm ? (
          <Button isDisabled={pending} label={t("cancel")} onClick={() => setConfirm(false)} />
        ) : null}
      </HStack>
      {message ? <Notice message={message} /> : null}
    </VStack>
  );
}
