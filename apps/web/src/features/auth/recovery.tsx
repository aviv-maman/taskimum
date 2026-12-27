"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import type { IssueRecoveryCodesResponse } from "@/lib/api/generated/types.gen";
import { completeRecovery, requestRecovery } from "./actions";
import { broadcast, confirmBrowser, reset } from "./browser-session";
import { Codes } from "./codes";
import { Email } from "./email";
import { normalizeEmail, useFormState } from "./form-state";
import { Notice } from "./notice";
import { Otp } from "./otp";
import { Panel } from "./panel";
import { Resend } from "./resend";
import { useIsHydrating } from "./use-is-hydrating";

type RecoveryProps = Readonly<{ onReturn: () => void }>;
type Step = "details" | "verifyNewEmail" | "unknown" | "complete";

function handleSignIn(): void {
  location.replace("/sign-in?existing=1");
}

export const Recovery: FC<RecoveryProps> = ({ onReturn }) => {
  const t = useTranslations("Auth");
  const state = useFormState();
  const [step, setStep] = useState<Step>("details");
  const [original, setOriginal] = useState("");
  const [address, setAddress] = useState("");
  const [originalError, setOriginalError] = useState("");
  const [addressError, setAddressError] = useState("");
  const [saved, setSaved] = useState("");
  const [savedError, setSavedError] = useState("");
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<IssueRecoveryCodesResponse | null>(null);
  const email = normalizeEmail(original);
  const replacementEmail = normalizeEmail(address);
  const isHydrating = useIsHydrating();
  const inactive = isHydrating || state.pending;
  const verifying = step === "verifyNewEmail";
  const blocked = verifying ? state.submitLimited : state.seconds > 0;
  const index = step === "details" ? 0 : verifying ? 1 : 2;

  const handleUnknown = (): void => {
    state.cancelWait();
    setStep("unknown");
    state.setMessage(t("unknown"));
  };

  const handleSend = async (): Promise<void> => {
    setSaved("");
    const result = await requestRecovery({ email, recoveryCode: saved, replacementEmail }).catch(
      () => undefined,
    );
    if (!result || (!result.ok && result.status >= 500)) {
      // The code may have been issued even if the response was lost.
      state.wait();
      state.setMessage(t("unavailable"));

      return;
    }
    if (!result.ok) {
      state.error(result, undefined, "send");

      return;
    }
    setOriginal(email);
    setAddress(replacementEmail);
    setCode("");
    state.setCodeError("");
    setStep("verifyNewEmail");
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t("requestHelp"));
  };

  const handleConfirm = async (): Promise<void> => {
    setSaved("");
    const result = await completeRecovery({
      code,
      confirmed: true,
      email,
      recoveryCode: saved,
      replacementEmail,
    }).catch(() => undefined);
    setCode("");
    if (!result || (!result.ok && result.status >= 500)) return handleUnknown();
    if (!result.ok) {
      if (result.code === "INVALID_VERIFICATION_CODE") state.setMessage(t("recoveryFailed"));
      else state.error(result, t("recoveryFailed"));

      return;
    }
    reset();
    broadcast("account-change");
    if (!(await confirmBrowser())) return handleUnknown();
    state.cancelWait();
    setCodes(result.data.recovery);
    setStep("complete");
  };

  const handleSubmit = (resend = false): void => {
    if (step === "unknown" || step === "complete" || inactive) return;
    if (resend ? state.seconds > 0 : blocked) return;
    if (!email || !replacementEmail || replacementEmail === email) {
      if (!email) setOriginalError(t("badEmail"));
      if (!replacementEmail || replacementEmail === email) setAddressError(t("badEmail"));

      return;
    }
    if (!/^(?:[\da-f]{32}|[\da-f]{4}(?:-[\da-f]{4}){7})$/i.test(saved)) {
      setSavedError(t("recoveryFailed"));

      return;
    }
    const confirming = verifying && !resend;
    if (confirming && !/^\d{6}$/.test(code)) {
      state.setCodeError(t("badCode"));

      return;
    }
    void state.run(confirming ? handleConfirm : handleSend);
  };

  return (
    <Panel
      isOutcome={step === "unknown"}
      step={index}
      steps={[t("details"), t("confirm"), t("finish")]}
      title={t("recover")}
    >
      <Notice isWarning={state.warning || step === "unknown"} message={state.message} />
      {step === "complete" ? (
        <>
          <Text as="p">{t("complete")}</Text>
          {codes ? (
            <Codes
              isPending={false}
              onSave={() => {
                setCodes(null);
                handleSignIn();
              }}
              set={codes}
            />
          ) : (
            <Button label={t("signIn")} onClick={handleSignIn} />
          )}
        </>
      ) : step === "unknown" ? (
        <>
          <Button label={t("existing")} onClick={handleSignIn} />
          <Button
            label={t("returnRecovery")}
            onClick={() => location.replace("/sign-in?recovery=1")}
          />
        </>
      ) : (
        <form
          inert={isHydrating}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <FormLayout>
            {verifying ? (
              <Otp
                error={state.codeError}
                isDisabled={inactive}
                label={t("newCode")}
                onChange={(value) => {
                  setCode(value);
                  state.setCodeError("");
                }}
                value={code}
              />
            ) : (
              <>
                <Email
                  error={originalError}
                  isDisabled={inactive}
                  label={t("original")}
                  onChange={(value) => {
                    setOriginal(value);
                    setOriginalError("");
                    if (replacementEmail) setAddressError("");
                  }}
                  value={original}
                />
                <Email
                  error={addressError}
                  isDisabled={inactive}
                  label={t("newEmail")}
                  name="replacementEmail"
                  onChange={(value) => {
                    setAddress(value);
                    setAddressError("");
                  }}
                  value={address}
                />
              </>
            )}
            <TextInput
              autoComplete="off"
              hasSpellCheck={false}
              htmlName="savedCode"
              isDisabled={inactive}
              isRequired
              label={t("savedCode")}
              onChange={(value) => {
                setSaved(value);
                setSavedError("");
              }}
              value={saved}
              {...(savedError ? { status: { message: savedError, type: "error" as const } } : {})}
            />
            {verifying ? (
              <Text as="p">{t("recoverWarning", { email: replacementEmail })}</Text>
            ) : null}
            <Button
              isDisabled={isHydrating || blocked}
              isLoading={state.pending}
              label={
                verifying
                  ? t("confirm")
                  : state.seconds
                    ? t("wait", { seconds: state.seconds })
                    : t("sendVerification")
              }
              type="submit"
              variant="primary"
            />
            {verifying ? (
              <Resend
                isDisabled={inactive}
                onClick={() => handleSubmit(true)}
                seconds={state.seconds}
              />
            ) : null}
            <Button isDisabled={inactive} label={t("cancel")} onClick={onReturn} type="button" />
          </FormLayout>
        </form>
      )}
    </Panel>
  );
};
