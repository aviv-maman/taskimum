"use client";
import { type FC, useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { useTranslations } from "next-intl";
import { requestFresh, verifyFresh } from "./actions";
import {
  broadcast,
  isCurrentSession,
  observeBrowser,
  reset,
  useBoundary,
  useSession,
} from "./browser-session";
import { useFormState } from "./form-state";
import { Notice } from "./notice";
import { Otp } from "./otp";
import { Resend } from "./resend";

type FreshProps = Readonly<{
  onClose: (outcome?: "fresh" | "stale" | "freshUnknown", replacement?: string) => void;
}>;

export const Fresh: FC<FreshProps> = ({ onClose }) => {
  const t = useTranslations("Auth");
  const session = useSession();
  const { dismissed } = useBoundary();
  const [expectedSessionId] = useState(session.sessionId);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const cancelled = useRef(false);
  const mounted = useRef(true);
  const state = useFormState();
  const blocked = sent ? state.submitLimited : state.seconds > 0;

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const handleCancel = (): void => {
    cancelled.current = true;
    setCode("");
    onClose();
  };

  const handleSend = async (): Promise<void> => {
    const result = await requestFresh({ expectedSessionId });
    if (cancelled.current || !mounted.current) return;
    if (!result.ok) {
      if (result.code === "SESSION_CHANGED") return onClose("stale");
      state.error(result, undefined, "send");

      return;
    }
    setSent(true);
    setCode("");
    state.setCodeError("");
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t("accepted"));
  };

  const handleConfirm = async (): Promise<void> => {
    const result = await verifyFresh({ code, expectedSessionId }).catch(() => undefined);
    setCode("");
    if (result && !result.ok && result.status < 500) {
      if (cancelled.current || !mounted.current) return;
      if (result.code === "SESSION_CHANGED") return onClose("stale");
      state.error(result);

      return;
    }

    // A cookie write can remount this session while the read is in flight.
    // Register that transition first so the new boundary won't invalidate the read.
    if (
      result?.ok &&
      result.data.user.id === session.user.id &&
      isCurrentSession(expectedSessionId)
    )
      reset(result.data.sessionId);

    // A cancelled action can still have rotated the browser credential.
    const observed = await observeBrowser();
    if (!result?.ok) {
      if (observed?.sessionId !== expectedSessionId) {
        location.reload();

        return;
      }
      if (cancelled.current || !mounted.current) return;
      onClose("freshUnknown");

      return;
    }
    const replacement = result.data.sessionId;
    if (result.data.user.id !== session.user.id || observed?.sessionId !== replacement) {
      location.reload();

      return;
    }
    if (!isCurrentSession(replacement)) return;
    broadcast("replacement");
    if (cancelled.current || dismissed()) {
      location.reload();

      return;
    }
    onClose("fresh", replacement);
  };

  return (
    <Dialog
      isOpen
      onOpenChange={(open) => {
        if (!open) handleCancel();
      }}
      padding={5}
      purpose="form"
    >
      <DialogHeader subtitle={t("freshInfo")} title={t("prompt")} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (state.pending || blocked) return;
          if (sent && !/^[0-9]{6}$/.test(code)) {
            state.setCodeError(t("badCode"));

            return;
          }
          void state.run(sent ? handleConfirm : handleSend);
        }}
      >
        <FormLayout>
          {sent ? (
            <Otp
              error={state.codeError}
              isDisabled={state.pending}
              onChange={(value) => {
                setCode(value);
                state.setCodeError("");
              }}
              value={code}
            />
          ) : null}
          <Notice message={state.message} />
          <Button
            isDisabled={blocked}
            isLoading={state.pending}
            label={sent ? t("verify") : t("sendCode")}
            type="submit"
            variant="primary"
          />
          {sent ? (
            <Resend
              isDisabled={state.pending}
              onClick={() => state.run(handleSend)}
              seconds={state.seconds}
            />
          ) : null}
          <Button label={t("cancel")} onClick={handleCancel} type="button" />
        </FormLayout>
      </form>
    </Dialog>
  );
};
