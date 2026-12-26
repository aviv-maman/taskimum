"use client";

import { type ReactNode, type Ref, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Section } from "@astryxdesign/core/Section";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { cleanupPath } from "@/lib/api/session-paths";
import { signOut, signOutAll } from "./actions";
import {
  broadcast,
  confirmBrowser,
  isCurrentSession,
  observeBrowser,
  Private,
  RecoveryReview,
  type ReviewedCodes,
  reset,
  useBoundary,
  useBrowserSession,
  usePrivateOverlay,
  useSession,
} from "./browser-session";
import { useCompletion } from "./completion-state";
import { Notice } from "./form";

export function Unavailable({
  retry = () => location.reload(),
  button,
}: {
  retry?: () => void;
  button?: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations("Auth");
  return (
    <Banner
      collapsible={false}
      isDismissable={false}
      role="alert"
      status="error"
      title={<Heading level={1}>{t("unavailable")}</Heading>}
    >
      <Button ref={button ?? null} label={t("retry")} onClick={retry} />
    </Banner>
  );
}

// A cookie replacement remounts the session subtree. Only a verified recovery
// target may cross that reset, and only within this account and page.
export function AccountBoundary(props: {
  children: ReactNode;
  session: Session;
  serverTime: number;
  verifyWorkspace: boolean;
}) {
  const [review, update] = useState<ReviewedCodes>();
  return (
    <RecoveryReview
      value={{
        target: review?.sessionId === props.session.sessionId ? review.target : undefined,
        update,
      }}
    >
      <Boundary key={props.session.sessionId} {...props} />
    </RecoveryReview>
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
  const { container, hidden, ready, dismissed, overlayVersion, retryButton, retry } =
    useBrowserSession(session, serverTime, verifyWorkspace);
  return (
    <Private value={{ dismissed, overlayVersion, retry, session }}>
      {hidden ? <Unavailable button={retryButton} retry={retry} /> : null}
      <Section ref={container} height="100%" hidden={hidden} padding={0} variant="transparent">
        {ready ? children : null}
      </Section>
    </Private>
  );
}

export function Exit({ all = false, dirty = false }: { all?: boolean; dirty?: boolean }) {
  const t = useTranslations("Auth");
  const { sessionId } = useSession();
  const { retry } = useBoundary();
  const [confirm, setConfirm] = usePrivateOverlay(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const show = useCompletion();
  const label = all ? t("all") : t("signOut");

  async function leave() {
    if (pending) return;
    setConfirm(false);
    setPending(true);
    reset(sessionId);
    try {
      const result = await (all ? signOutAll : signOut)({ confirmed: true });
      if (!isCurrentSession(sessionId)) return;
      if (!result.ok && (result.status === 403 || result.status === 400)) {
        setMessage(t("outFailed"));
        return;
      }
      reset();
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
      if (!isCurrentSession(sessionId)) return;
      // Proxy can reject an ambiguous cookie before the action reaches the server.
      const cleanup = await fetch(cleanupPath, {
        body: JSON.stringify({ confirmed: true }),
        headers: { "content-type": "application/json", "x-taskimum-action": "sign-out" },
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      }).catch(() => undefined);
      const observed = await observeBrowser();
      if (!isCurrentSession(sessionId)) return;
      if (observed === undefined || observed?.sessionId === sessionId) {
        if (observed === undefined) retry();
        setMessage(t("outFailed"));
        return;
      }
      reset();
      if (observed) location.replace("/");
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
      <Text as="p">{t("tabs")}</Text>
      <HStack gap={2} wrap="wrap">
        <Button
          isLoading={pending}
          label={label}
          onClick={() => {
            if (all || dirty) setConfirm(true);
            else void leave();
          }}
        />
      </HStack>
      <AlertDialog
        actionLabel={label}
        actionVariant="destructive"
        cancelLabel={t("cancel")}
        description={[dirty ? t("unsaved") : "", t("tabs")].filter(Boolean).join(" ")}
        isOpen={confirm}
        onAction={() => void leave()}
        onOpenChange={setConfirm}
        title={t("confirmSignOut")}
      />
      {message ? <Notice message={message} warning /> : null}
    </VStack>
  );
}
