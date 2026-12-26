"use client";

import { useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { VStack } from "@astryxdesign/core/Stack";
import { useTranslations } from "next-intl";
import { requestFresh, verifyFresh } from "./actions";
import { broadcast, confirmBrowser, reset, useSession } from "./browser-session";
import { Notice, Otp, Resend } from "./form";
import { useFormState } from "./form-state";

export function Fresh({ close }: { close: (outcome?: "fresh" | "stale") => void }) {
  const t = useTranslations("Auth");
  const session = useSession();
  const [expectedSessionId] = useState(session.sessionId);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const cancelled = useRef(false);
  const state = useFormState();

  function cancel() {
    cancelled.current = true;
    setCode("");
    close();
  }

  async function send() {
    const result = await requestFresh({ expectedSessionId });
    if (cancelled.current) return;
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
      state.setMessage(t("badCode"));
      return;
    }
    const result = await verifyFresh({ code, expectedSessionId }).catch(() => undefined);
    setCode("");
    if (!result?.ok) {
      if (result?.code === "SESSION_CHANGED") return close("stale");
      if (result) state.error(result, t("freshUnknown"));
      else state.setMessage(t("freshUnknown"));
      if (!result || result.status >= 500) {
        if (!(await confirmBrowser(expectedSessionId))) location.reload();
      }
      return;
    }
    reset(result.data.sessionId);
    broadcast("replacement");
    if (
      cancelled.current ||
      result.data.user.id !== session.user.id ||
      !(await confirmBrowser(result.data.sessionId))
    ) {
      location.reload();
      return;
    }
    close("fresh");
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
        onSubmit={(e) => {
          e.preventDefault();
          void state.run(sent ? confirm : send);
        }}
      >
        <VStack gap={3}>
          {sent ? <Otp change={setCode} value={code} /> : null}
          <Notice message={state.message} />
          <Button
            isLoading={state.pending}
            label={sent ? t("verify") : t("sendCode")}
            type="submit"
            variant="primary"
          />
          {sent ? <Resend onClick={() => state.run(send)} state={state} /> : null}
          <Button label={t("cancel")} onClick={cancel} type="button" />
        </VStack>
      </form>
    </Dialog>
  );
}
