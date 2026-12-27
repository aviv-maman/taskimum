"use client";
import { type FC, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import type { GetCurrentSessionResponse as Session } from "@/lib/api/generated/types.gen";
import { changeEmail, verifyNew, verifyOriginal } from "./actions";
import { broadcast, confirmBrowser, reset } from "./browser-session";
import { useCompletion } from "./completion-state";
import { Email } from "./email";
import { normalizeEmail, useFormState } from "./form-state";
import { Fresh } from "./fresh";
import { Notice } from "./notice";
import { Otp } from "./otp";
import { Panel } from "./panel";
import { Resend } from "./resend";
import { usePrivateOverlay } from "./session-context";
import { useIsHydrating } from "./use-is-hydrating";
import { useOtpField } from "./use-otp-field";

type EmailChangeProps = Readonly<{ session: Session; onReturn: () => void }>;
type Step =
  | { kind: "details"; address: string }
  | {
      kind: "verifyCurrentEmail" | "restart" | "verifyNewEmail";
      email: string;
      replacementEmail: string;
    };

export const EmailChange: FC<EmailChangeProps> = ({ session, onReturn }) => {
  const t = useTranslations("Auth");
  const show = useCompletion();
  const state = useFormState();
  const [step, setStep] = useState<Step>({ address: "", kind: "details" });
  const [addressError, setAddressError] = useState("");
  const otp = useOtpField();
  const [fresh, setFresh] = usePrivateOverlay(false);
  const isHydrating = useIsHydrating();
  const inactive = isHydrating || state.pending;
  const details = step.kind === "details";
  const confirming = step.kind === "verifyNewEmail";
  const email = details ? normalizeEmail(session.user.email) : step.email;
  const replacementEmail = details ? normalizeEmail(step.address) : step.replacementEmail;
  const change = { expectedSessionId: session.sessionId, replacementEmail };
  const blocked = details ? state.seconds > 0 : state.submitLimited;
  const index = details ? 0 : confirming ? 2 : 1;

  const handleReauthenticate = (): void => {
    state.cancelWait();
    otp.reset();
    setStep({ address: details ? step.address : replacementEmail, kind: "details" });
    setFresh(true);
  };

  const handleUnknown = (): void => {
    state.cancelWait();
    show({ kind: "unknown" });
  };

  const handleConfirm = async (): Promise<void> => {
    const result = await changeEmail({ ...change, code: otp.value, confirmed: true }).catch(
      () => undefined,
    );
    otp.reset();
    if (!result || (!result.ok && result.status >= 500)) return handleUnknown();
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") return handleReauthenticate();
      if (result.code === "INVALID_VERIFICATION_CODE") otp.setError(t("invalid"));
      else state.error(result, t("recoveryFailed"));

      return;
    }
    reset();
    broadcast("account-change");
    if (!(await confirmBrowser())) return handleUnknown();
    show({ kind: "updated", set: result.data.recovery });
  };

  const handleRequest = async (resend: boolean): Promise<void> => {
    const verifyingCurrent = step.kind === "verifyCurrentEmail" && !resend;
    const requestCurrent = !confirming && !verifyingCurrent;
    const result = await (requestCurrent
      ? verifyOriginal(change)
      : verifyNew(confirming ? { ...change, resend: true } : { ...change, currentCode: otp.value })
    ).catch(() => undefined);

    // Current-code consumption can commit before replacement issuance fails.
    if (
      verifyingCurrent &&
      (!result || (!result.ok && (result.status === 429 || result.status >= 500)))
    ) {
      otp.reset();
      setStep({ email, kind: "restart", replacementEmail });
    }
    if (!result || (!result.ok && result.status >= 500)) {
      state.setMessage(t("unavailable"));

      return;
    }
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") return handleReauthenticate();
      if (result.code === "INVALID_VERIFICATION_CODE") otp.setError(t("invalid"));
      else state.error(result, undefined, verifyingCurrent ? "submit" : "send");

      return;
    }
    otp.reset();
    setStep({
      email,
      kind: requestCurrent ? "verifyCurrentEmail" : "verifyNewEmail",
      replacementEmail,
    });
    state.wait(result.data.resendAfterSeconds);
    state.setMessage(t(resend ? "latest" : "checkEmail"));
  };

  const handleSubmit = (resend = false): void => {
    if (inactive || (step.kind === "restart" && !resend)) return;
    if (resend ? state.seconds > 0 : blocked) return;
    if (!email || !replacementEmail || replacementEmail === email) {
      setAddressError(t("badEmail"));

      return;
    }
    if (!details && !resend && !otp.validate()) return;
    void state.run(confirming && !resend ? handleConfirm : () => handleRequest(resend));
  };

  return (
    <Panel
      step={index}
      steps={[t("details"), t("verify"), t("confirm"), t("finish")]}
      title={t("change")}
    >
      <Notice
        isWarning={state.warning}
        message={
          step.kind === "restart"
            ? [state.message, t("restartCurrent")].filter(Boolean).join(" ")
            : state.message
        }
      />
      <form
        inert={isHydrating}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          handleSubmit();
        }}
      >
        <FormLayout>
          {details ? (
            <Email
              error={addressError}
              isDisabled={inactive}
              label={t("newEmail")}
              name="replacementEmail"
              onChange={(address) => {
                setStep({ address, kind: "details" });
                setAddressError("");
              }}
              value={step.address}
            />
          ) : step.kind !== "restart" ? (
            <Otp
              error={otp.error}
              isDisabled={inactive}
              label={t(confirming ? "newCode" : "currentCode")}
              onChange={otp.onChange}
              value={otp.value}
            />
          ) : null}
          {confirming ? (
            <Text as="p">
              {t(session.user.owner ? "ownerWarning" : "changeWarning", {
                email: replacementEmail,
              })}
            </Text>
          ) : null}
          {step.kind !== "restart" ? (
            <Button
              isDisabled={isHydrating || blocked}
              isLoading={state.pending}
              label={
                details && state.seconds
                  ? t("wait", { seconds: state.seconds })
                  : t(details ? "sendVerification" : confirming ? "confirm" : "verify")
              }
              type="submit"
              variant="primary"
            />
          ) : null}
          {!details ? (
            <Resend
              isDisabled={inactive}
              onClick={() => handleSubmit(true)}
              seconds={state.seconds}
            />
          ) : null}
          <Button isDisabled={inactive} label={t("cancel")} onClick={onReturn} type="button" />
        </FormLayout>
      </form>
      {fresh ? (
        <Fresh
          onClose={(outcome) => {
            setFresh(false);
            if (outcome) {
              setStep({ address: "", kind: "details" });
              otp.reset();
              state.setWarning(outcome === "freshUnknown");
              state.setMessage(t(outcome));
            }
          }}
        />
      ) : null}
    </Panel>
  );
};
