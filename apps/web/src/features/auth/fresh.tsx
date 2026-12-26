"use client";

import { useEffect, useRef, useState } from "react";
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
import { Notice, Otp, Resend } from "./form";
import { useFormState } from "./form-state";

export function Fresh({
  close,
}: {
  close: (outcome?: "fresh" | "stale" | "freshUnknown", replacement?: string) => void;
}) {
  const t = useTranslations("Auth");
  const session = useSession();
  const { dismissed } = useBoundary();
  const [expectedSessionId] = useState(session.sessionId);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const cancelled = useRef(false);
  const mounted = useRef(true);
  const state = useFormState();

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function cancel() {
    cancelled.current = true;
    setCode("");
    close();
  }

  async function send() {
    const result = await requestFresh({ expectedSessionId });
    if (cancelled.current || !mounted.current) return;
    if (!result.ok) {
      if (result.code === "SESSION_CHANGED") return close("stale");
      state.error(result);
      return;
    }
    setSent(true);
    setCode("");
    state.wait();
    state.setMessage(t("accepted"));
  }

  async function confirm() {
    if (!/^[0-9]{6}$/.test(code)) {
      state.setCodeError(t("badCode"));
      return;
    }
    const result = await verifyFresh({ code, expectedSessionId }).catch(() => undefined);
    setCode("");
    if (result && !result.ok && result.status < 500) {
      if (cancelled.current || !mounted.current) return;
      if (result.code === "SESSION_CHANGED") return close("stale");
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
      close("freshUnknown");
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
    close("fresh", replacement);
  }
  return (
    <Dialog
      isOpen
      onOpenChange={(open) => {
        if (!open) cancel();
      }}
      padding={5}
      purpose="form"
    >
      <DialogHeader subtitle={t("freshInfo")} title={t("prompt")} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void state.run(sent ? confirm : send);
        }}
      >
        <FormLayout>
          {sent ? <Otp change={setCode} state={state} value={code} /> : null}
          <Notice message={state.message} />
          <Button
            isLoading={state.pending}
            label={sent ? t("verify") : t("sendCode")}
            type="submit"
            variant="primary"
          />
          {sent ? <Resend onClick={() => state.run(send)} state={state} /> : null}
          <Button label={t("cancel")} onClick={cancel} type="button" />
        </FormLayout>
      </form>
    </Dialog>
  );
}
