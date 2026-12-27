"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import type {
  GetCurrentSessionResponse as Session,
  IssueRecoveryCodesResponse as SetData,
} from "@/lib/api/generated/types.gen";
import {
  changeEmail,
  completeRecovery,
  requestRecovery,
  verifyNew,
  verifyOriginal,
} from "./actions";
import { broadcast, confirmBrowser, reset, usePrivateOverlay } from "./browser-session";
import { Codes } from "./codes";
import { useCompletion } from "./completion-state";
import { Email } from "./email";
import { normalizeEmail, useFormState } from "./form-state";
import { Fresh } from "./fresh";
import { Notice } from "./notice";
import { Otp } from "./otp";
import { Panel } from "./panel";
import { Resend } from "./resend";
import { useIsHydrating } from "./use-is-hydrating";

type IdentityProps = Readonly<{ session?: Session; onReturn: () => void }>;

export const Identity: FC<IdentityProps> = ({ session, onReturn }) => {
  const t = useTranslations("Auth");
  const show = useCompletion();
  const [original, setOriginal] = useState(session?.user.email ?? "");
  const [address, setAddress] = useState("");
  const [originalError, setOriginalError] = useState("");
  const [addressError, setAddressError] = useState("");
  const [savedError, setSavedError] = useState("");
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState("");
  const [fresh, setFresh] = usePrivateOverlay(false);
  const [step, setStep] = useState<
    "details" | "current" | "restart" | "new" | "unknown" | "complete"
  >("details");
  const [set, setCodes] = useState<SetData | null>(null);
  const state = useFormState();
  const email = normalizeEmail(original);
  const replacementEmail = normalizeEmail(address);
  const title = t(session ? "change" : "recover");
  const steps = session
    ? [t("details"), t("verify"), t("confirm"), t("finish")]
    : [t("details"), t("confirm"), t("finish")];
  const current = step === "current" || step === "restart";
  const index =
    step === "details" ? 0 : current ? 1 : step === "new" ? steps.length - 2 : steps.length - 1;
  const submitting = step === "new";
  const isHydrating = useIsHydrating();
  const inactive = isHydrating || state.pending;
  const blocked = step === "details" ? state.seconds > 0 : state.submitLimited;

  const handleSignIn = (): void => location.replace("/sign-in?existing=1");

  function unknown(): void {
    state.cancelWait();
    if (session) {
      show({ kind: "unknown" });

      return;
    }
    setStep("unknown");
    setCode("");
    setSaved("");
    state.setMessage(t("unknown"));
  }

  const handleRequest = async (resend: boolean): Promise<void> => {
    const recovery = { email, recoveryCode: saved, replacementEmail };
    const change = { expectedSessionId: session?.sessionId ?? "", replacementEmail };
    setSaved("");
    if (submitting && !resend) {
      const result = await (session
        ? changeEmail({ ...change, code, confirmed: true })
        : completeRecovery({ ...recovery, code, confirmed: true })
      ).catch(() => undefined);
      setCode("");
      if (!result || (!result.ok && result.status >= 500)) {
        unknown();

        return;
      }
      if (!result.ok) {
        if (result.code === "REAUTHENTICATION_REQUIRED") {
          state.cancelWait();
          setStep("details");
          setFresh(true);

          return;
        }
        if (!session && result.code === "INVALID_VERIFICATION_CODE")
          state.setMessage(t("recoveryFailed"));
        else state.error(result, t("recoveryFailed"));

        return;
      }
      reset();
      broadcast("account-change");
      if (!(await confirmBrowser())) {
        unknown();

        return;
      }
      if (session) {
        show({ kind: "updated", set: result.data.recovery });

        return;
      }
      setCodes(result.data.recovery);
      state.cancelWait();
      setStep("complete");

      return;
    }
    const sending = step === "details" || resend;
    const requestCurrent = step === "details" || (current && resend);
    const result = await (!session
      ? requestRecovery(recovery)
      : requestCurrent
        ? verifyOriginal(change)
        : verifyNew(step === "new" ? { ...change, resend: true } : { ...change, currentCode: code })
    ).catch(() => undefined);
    // Current-code consumption commits before replacement issuance. Even a 429
    // can arrive after consumption, so only a fresh proof can resume this step.
    if (
      step === "current" &&
      !resend &&
      (!result || (!result.ok && (result.status === 429 || result.status >= 500)))
    ) {
      setCode("");
      state.setCodeError("");
      setStep("restart");
    }
    if (!result || (!result.ok && result.status >= 500)) {
      // A lost response can still mean the recovery OTP was sent.
      if (!session && sending) state.wait();
      state.setMessage(t("unavailable"));

      return;
    }
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") {
        state.cancelWait();
        setStep("details");
        setCode("");
        state.setCodeError("");
        setFresh(true);

        return;
      }
      state.error(result, undefined, sending ? "send" : "submit");

      return;
    }
    setCode("");
    // Commit the normalized pair from this submission for confirmation and resends.
    setOriginal(email);
    setAddress(replacementEmail);
    setStep(session && requestCurrent ? "current" : "new");
    state.setCodeError("");
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t(!session ? "requestHelp" : resend ? "latest" : "checkEmail"));
  };

  const handleSubmit = (resend = false): void => {
    if (step === "unknown" || step === "complete" || inactive) return;
    if (step === "restart" && !resend) return;
    if (resend ? state.seconds > 0 : blocked) return;
    if (!email || !replacementEmail || replacementEmail === email) {
      if (!email) setOriginalError(t("badEmail"));
      if (!replacementEmail || replacementEmail === email) setAddressError(t("badEmail"));

      return;
    }
    if (!session && !/^(?:[\da-f]{32}|[\da-f]{4}(?:-[\da-f]{4}){7})$/i.test(saved)) {
      setSavedError(t("recoveryFailed"));

      return;
    }
    if (step !== "details" && !resend && !/^\d{6}$/.test(code)) {
      state.setCodeError(t("badCode"));

      return;
    }
    void state.run(() => handleRequest(resend));
  };

  return (
    <Panel isOutcome={step === "unknown"} step={index} steps={steps} title={title}>
      <Notice
        isWarning={state.warning || step === "unknown"}
        message={
          step === "restart"
            ? [state.message, t("restartCurrent")].filter(Boolean).join(" ")
            : state.message
        }
      />
      {step === "complete" ? (
        <>
          <Text as="p">{t("complete")}</Text>
          {set ? (
            <Codes
              isPending={false}
              onSave={() => {
                setCodes(null);
                handleSignIn();
              }}
              set={set}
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
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
        >
          <FormLayout>
            {step === "details" ? (
              <>
                {!session ? (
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
                ) : null}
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
            ) : step !== "restart" ? (
              <Otp
                label={t(step === "current" ? "currentCode" : "newCode")}
                onChange={setCode}
                state={state}
                value={code}
              />
            ) : null}
            {!session ? (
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
            ) : null}
            {submitting ? (
              <Text as="p">
                {t(
                  session
                    ? session.user.owner
                      ? "ownerWarning"
                      : "changeWarning"
                    : "recoverWarning",
                  { email: replacementEmail },
                )}
              </Text>
            ) : null}
            {step !== "restart" ? (
              <Button
                isDisabled={isHydrating || blocked}
                isLoading={state.pending}
                label={
                  step === "details" && state.seconds
                    ? t("wait", { seconds: state.seconds })
                    : t(submitting ? "confirm" : step === "current" ? "verify" : "sendVerification")
                }
                type="submit"
                variant="primary"
              />
            ) : null}
            {step !== "details" ? (
              <Resend onClick={() => handleSubmit(true)} state={state} />
            ) : null}
            <Button isDisabled={inactive} label={t("cancel")} onClick={onReturn} type="button" />
          </FormLayout>
        </form>
      )}
      {fresh ? (
        <Fresh
          onClose={(outcome) => {
            setFresh(false);
            if (outcome) {
              setAddress("");
              setCode("");
              state.setWarning(outcome === "freshUnknown");
              state.setMessage(t(outcome));
            }
          }}
        />
      ) : null}
    </Panel>
  );
};
