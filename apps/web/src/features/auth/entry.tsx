"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import { requestCode, verifyCode } from "./actions";
import { broadcast, confirmBrowser, reset } from "./browser-session";
import { withDestination } from "./destination";
import { Email, Notice, Otp, Panel, Resend } from "./form";
import { normalizeEmail, useFormState } from "./form-state";
import { Identity } from "./identity";

export function Entry({
  registration,
  recovery,
  next,
}: {
  registration: boolean | null;
  recovery: boolean;
  next: string;
}) {
  const t = useTranslations("Auth");
  const [intent, setIntent] = useState<"sign-in" | "register">("sign-in");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [recover, setRecover] = useState(recovery);
  const [existing, setExisting] = useState(recovery);
  const state = useFormState();
  const registering = intent === "register";
  const title = registering ? t("register") : t("signIn");

  function start(mode: "sign-in" | "register") {
    setCode("");
    state.cancelWait();
    state.setCodeError("");
    setSent(false);
    setIntent(mode);
    state.setMessage("");
    setUnknown(false);
  }

  async function send() {
    const address = normalizeEmail(email);
    if (!address) {
      state.setMessage(t("badEmail"));
      return;
    }
    const result = await requestCode({ email: address, intent });
    if (!result.ok) {
      state.error(result);
      return;
    }
    setCode("");
    setEmail(address);
    setSent(true);
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t(registering ? "registered" : "accepted"));
  }
  const uncertain = t(registering ? "interruptedRegister" : "interruptedSignIn");

  async function verify() {
    if (!/^[0-9]{6}$/.test(code)) {
      state.setCodeError(t("badCode"));
      return;
    }
    const result = await verifyCode({
      code,
      email,
      intent,
      ...(registering ? { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}),
    }).catch(() => undefined);
    setCode("");
    if (result?.ok) {
      reset(result.data.sessionId);
      if (await confirmBrowser(result.data.sessionId)) {
        broadcast("sign-in");
        location.replace(
          result.data.user.onboardingComplete ? next : withDestination("/onboarding", next),
        );
        return;
      }
    } else if (result && result.status < 500 && result.status !== 409) {
      state.error(result);
      return;
    }
    setExisting(true);
    state.cancelWait();
    setUnknown(true);
    state.setMessage(uncertain);
  }
  if (recover)
    return (
      <Identity
        onReturn={() => {
          start("sign-in");
          setExisting(true);
          setEmail("");
          setRecover(false);
        }}
      />
    );
  return (
    <Panel title={sent ? t("checkEmail") : title}>
      <Text as="p">{sent ? email : registering ? t("registerHelp") : t("emailHelp")}</Text>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void state.run(sent ? verify : send, sent ? uncertain : undefined);
        }}
      >
        <FormLayout>
          {sent ? (
            <Otp change={setCode} state={state} value={code} />
          ) : (
            <Email change={setEmail} label={t("email")} value={email} />
          )}
          <Notice message={state.message} warning={unknown} />
          {unknown ? (
            <Button
              label={t("check")}
              onClick={() => location.replace("/sign-in?existing=1")}
              type="button"
            />
          ) : (
            <Button
              isLoading={state.pending}
              label={
                sent
                  ? registering
                    ? t("create")
                    : t("signIn")
                  : registering
                    ? t("sendVerification")
                    : t("send")
              }
              type="submit"
              variant="primary"
            />
          )}
          {sent && !unknown ? (
            <>
              <Text as="p">{t("latest")}</Text>
              <Resend onClick={() => state.run(send)} state={state} />
              <Button
                isDisabled={state.pending}
                label={t("edit")}
                onClick={() => start(intent)}
                type="button"
                variant="ghost"
              />
            </>
          ) : null}
        </FormLayout>
      </form>
      {registering ? (
        <Button isDisabled={state.pending} label={t("existing")} onClick={() => start("sign-in")} />
      ) : (
        <>
          {!sent && !existing && registration ? (
            <Button
              isDisabled={state.pending}
              label={t("register")}
              onClick={() => start("register")}
            />
          ) : null}
          {!sent && !existing && registration === false ? (
            <Text as="p">{t("disabled")}</Text>
          ) : null}
          <Button
            isDisabled={state.pending}
            label={t("recover")}
            onClick={() => {
              setCode("");
              setEmail("");
              state.cancelWait();
              setRecover(true);
            }}
            variant="ghost"
          />
        </>
      )}
    </Panel>
  );
}
