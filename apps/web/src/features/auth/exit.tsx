"use client";
import { type FC, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import { cleanupPath } from "@/lib/api/session-paths";
import { signOut, signOutAll } from "./actions";
import {
  broadcast,
  confirmBrowser,
  isCurrentSession,
  observeBrowser,
  reset,
} from "./browser-session";
import { useCompletion } from "./completion-state";
import { Notice } from "./notice";
import { useBoundary, usePrivateOverlay, useSession } from "./session-context";

type ExitProps = Readonly<{ isGlobal?: boolean; isDirty?: boolean }>;

export const Exit: FC<ExitProps> = ({ isGlobal = false, isDirty = false }) => {
  const t = useTranslations("Auth");
  const { sessionId } = useSession();
  const { retry } = useBoundary();
  const [confirm, setConfirm] = usePrivateOverlay(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const show = useCompletion();
  const label = isGlobal ? t("all") : t("signOut");

  const handleLeave = async (): Promise<void> => {
    if (pending) return;
    setConfirm(false);
    setPending(true);
    reset(sessionId);
    try {
      const result = await (isGlobal ? signOutAll : signOut)({ confirmed: true });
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
          kind: isGlobal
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
        show({ kind: isGlobal ? "allUnknown" : "outUnknown" });
      } else location.replace("/sign-in");
    } finally {
      setPending(false);
    }
  };

  return (
    <VStack gap={2}>
      <Text as="p">{t("tabs")}</Text>
      <HStack gap={2} wrap="wrap">
        <Button
          isLoading={pending}
          label={label}
          onClick={() => {
            if (isGlobal || isDirty) setConfirm(true);
            else void handleLeave();
          }}
        />
      </HStack>
      <AlertDialog
        actionLabel={label}
        actionVariant="destructive"
        cancelLabel={t("cancel")}
        description={[isDirty ? t("unsaved") : "", t("tabs")].filter(Boolean).join(" ")}
        isOpen={confirm}
        onAction={() => void handleLeave()}
        onOpenChange={setConfirm}
        title={t("confirmSignOut")}
      />
      {message ? <Notice isWarning message={message} /> : null}
    </VStack>
  );
};
