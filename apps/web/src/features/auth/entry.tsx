"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import { requestCode, verifyCode } from "./actions";
import { broadcast, confirmBrowser, reset } from "./browser-session";
import { withDestination } from "./destination";
import { Email } from "./email";
import { normalizeEmail, useFormState } from "./form-state";
import { Notice } from "./notice";
import { Otp } from "./otp";
import { Panel } from "./panel";
import { Recovery } from "./recovery";
import { Resend } from "./resend";
import { useIsHydrating } from "./use-is-hydrating";

type EntryProps = Readonly<{
  isRegistrationAvailable: boolean | null;
  isRecovery: boolean;
  next: string;
}>;

export const Entry: FC<EntryProps> = ({ isRegistrationAvailable, isRecovery, next }) => {
  const t = useTranslations("Auth");
  const [intent, setIntent] = useState<"sign-in" | "register">("sign-in");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code" | "unknown">("email");
  const [emailError, setEmailError] = useState("");
  const sent = step === "code";
  const unknown = step === "unknown";
  const [recover, setRecover] = useState(isRecovery);
  const [existing, setExisting] = useState(isRecovery);
  const address = normalizeEmail(email);
  const state = useFormState(address);
  const isHydrating = useIsHydrating();
  const inactive = isHydrating || state.pending;
  const blocked = sent ? state.submitLimited : state.seconds > 0;
  const registering = intent === "register";
  const title = registering ? t("register") : t("signIn");

  const handleStart = (mode: "sign-in" | "register"): void => {
    setCode("");
    state.setCodeError("");
    setStep("email");
    setIntent(mode);
    state.setMessage("");
    setEmailError("");
  };

  const handleSend = async (): Promise<void> => {
    const result = await requestCode({ email: address, intent });
    if (!result.ok) {
      state.error(result, undefined, "send");

      return;
    }
    setCode("");
    setEmail(address);
    setStep("code");
    state.setCodeError("");
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t(registering ? "registered" : "accepted"));
  };
  const uncertain = t(registering ? "interruptedRegister" : "interruptedSignIn");

  const handleVerify = async (): Promise<void> => {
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
    state.cancelWait();
    setEmail("");
    setStep("unknown");
    state.setMessage(uncertain);
  };

  const handleSubmit = (): void => {
    if (unknown || inactive || blocked) return;
    if (sent) {
      if (!/^[0-9]{6}$/.test(code)) {
        state.setCodeError(t("badCode"));

        return;
      }
      void state.run(handleVerify, uncertain);

      return;
    }
    if (!address) {
      setEmailError(t("badEmail"));

      return;
    }
    void state.run(handleSend);
  };

  if (recover)
    return (
      <Recovery
        onReturn={() => {
          handleStart("sign-in");
          setExisting(true);
          setEmail("");
          setRecover(false);
        }}
      />
    );

  return (
    <Panel isOutcome={unknown} title={unknown ? t("interrupted") : sent ? t("checkEmail") : title}>
      <Notice isWarning={unknown} message={state.message} />
      {unknown ? (
        <Button
          label={t("check")}
          onClick={() => location.replace("/sign-in?existing=1")}
          type="button"
        />
      ) : (
        <>
          <Text as="p">{sent ? email : registering ? t("registerHelp") : t("emailHelp")}</Text>
          <form
            inert={isHydrating}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              handleSubmit();
            }}
          >
            <FormLayout>
              {sent ? (
                <Otp
                  error={state.codeError}
                  isDisabled={inactive}
                  onChange={(value) => {
                    setCode(value);
                    state.setCodeError("");
                  }}
                  value={code}
                />
              ) : (
                <Email
                  error={emailError}
                  isDisabled={inactive}
                  label={t("email")}
                  onChange={(value) => {
                    setEmail(value);
                    setEmailError("");
                  }}
                  value={email}
                />
              )}
              <Button
                isDisabled={isHydrating || blocked}
                isLoading={state.pending}
                label={
                  sent
                    ? registering
                      ? t("create")
                      : t("signIn")
                    : state.seconds
                      ? t("wait", { seconds: state.seconds })
                      : registering
                        ? t("sendVerification")
                        : t("send")
                }
                type="submit"
                variant="primary"
              />
              {sent ? (
                <>
                  <Text as="p">{t("latest")}</Text>
                  <Resend
                    isDisabled={inactive}
                    onClick={() => state.run(handleSend)}
                    seconds={state.seconds}
                  />
                  <Button
                    isDisabled={inactive}
                    label={t("edit")}
                    onClick={() => handleStart(intent)}
                    type="button"
                    variant="ghost"
                  />
                </>
              ) : null}
            </FormLayout>
          </form>
          {registering ? (
            <Button
              isDisabled={inactive}
              label={t("existing")}
              onClick={() => handleStart("sign-in")}
            />
          ) : (
            <>
              {!sent && !existing && isRegistrationAvailable ? (
                <Button
                  isDisabled={inactive}
                  label={t("register")}
                  onClick={() => handleStart("register")}
                />
              ) : null}
              {!sent && !existing && isRegistrationAvailable === false ? (
                <Text as="p">{t("disabled")}</Text>
              ) : null}
              <Button
                isDisabled={inactive}
                label={t("recover")}
                onClick={() => {
                  setCode("");
                  setEmail("");
                  setRecover(true);
                }}
                variant="ghost"
              />
            </>
          )}
        </>
      )}
    </Panel>
  );
};
