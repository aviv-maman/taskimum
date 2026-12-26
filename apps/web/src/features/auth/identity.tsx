"use client";

import { useState } from "react";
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
import { Email, Notice, Otp, Panel, Resend } from "./form";
import { normalizeEmail, useFormState } from "./form-state";
import { Fresh } from "./fresh";

export function Identity({ session, onReturn }: { session?: Session; onReturn: () => void }) {
  const t = useTranslations("Auth");
  const show = useCompletion();
  const [original, setOriginal] = useState(session?.user.email ?? "");
  const [address, setAddress] = useState("");
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState("");
  const [fresh, setFresh] = usePrivateOverlay(false);
  const [step, setStep] = useState<"details" | "current" | "new" | "unknown" | "complete">(
    "details",
  );
  const [set, setCodes] = useState<SetData | null>(null);
  const state = useFormState();
  const email = normalizeEmail(original);
  const replacementEmail = normalizeEmail(address);
  const title = t(session ? "change" : "recover");
  const steps = session
    ? [t("details"), t("verify"), t("confirm"), t("finish")]
    : [t("details"), t("confirm"), t("finish")];
  const index =
    step === "details"
      ? 0
      : step === "current"
        ? 1
        : step === "new"
          ? steps.length - 2
          : steps.length - 1;
  const submitting = step === "new";

  const existing = () => location.replace("/sign-in?existing=1");

  function unknown() {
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

  async function submit(resend = false) {
    if (!email || !replacementEmail || replacementEmail === email) {
      state.setMessage(t("badEmail"));
      return;
    }
    if (!session && !/^(?:[\da-f]{32}|[\da-f]{4}(?:-[\da-f]{4}){7})$/i.test(saved)) {
      state.setMessage(t("recoveryFailed"));
      return;
    }
    if (step !== "details" && !resend && !/^\d{6}$/.test(code)) {
      state.setCodeError(t("badCode"));
      return;
    }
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
    const result = await (!session
      ? requestRecovery(recovery)
      : step === "details" || (step === "current" && resend)
        ? verifyOriginal(change)
        : verifyNew(
            step === "new" ? { ...change, resend: true } : { ...change, currentCode: code },
          ));
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") {
        state.cancelWait();
        setStep("details");
        setCode("");
        setFresh(true);
        return;
      }
      state.error(result);
      return;
    }
    setCode("");
    setStep(session && (step === "details" || (step === "current" && resend)) ? "current" : "new");
    state.wait();
    state.setMessage(t(!session ? "requestHelp" : resend ? "latest" : "checkEmail"));
  }
  return (
    <Panel step={index} steps={steps} title={title}>
      {step === "complete" ? (
        <>
          <Text as="p">{t("complete")}</Text>
          {set ? (
            <Codes
              pending={false}
              save={() => {
                setCodes(null);
                existing();
              }}
              set={set}
            />
          ) : (
            <Button label={t("signIn")} onClick={existing} />
          )}
        </>
      ) : step === "unknown" ? (
        <>
          <Notice message={state.message} warning />
          <Button label={t("existing")} onClick={existing} />
          <Button
            label={t("returnRecovery")}
            onClick={() => location.replace("/sign-in?recovery=1")}
          />
        </>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void state.run(() => submit());
          }}
        >
          <FormLayout>
            {step === "details" ? (
              <>
                {!session ? (
                  <Email change={setOriginal} label={t("original")} value={original} />
                ) : null}
                <Email
                  change={setAddress}
                  label={t("newEmail")}
                  name="replacementEmail"
                  value={address}
                />
              </>
            ) : (
              <Otp
                change={setCode}
                label={t(step === "current" ? "currentCode" : "newCode")}
                state={state}
                value={code}
              />
            )}
            {!session ? (
              <TextInput
                autoComplete="off"
                hasSpellCheck={false}
                htmlName="savedCode"
                isRequired
                label={t("savedCode")}
                onChange={setSaved}
                value={saved}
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
            <Notice message={state.message} warning={state.warning} />
            <Button
              isLoading={state.pending}
              label={t(submitting ? "confirm" : step === "current" ? "verify" : "sendVerification")}
              type="submit"
              variant="primary"
            />
            {step !== "details" ? (
              <Resend onClick={() => state.run(() => submit(true))} state={state} />
            ) : null}
            <Button
              isDisabled={state.pending}
              label={t("cancel")}
              onClick={onReturn}
              type="button"
            />
          </FormLayout>
        </form>
      )}
      {fresh ? (
        <Fresh
          close={(outcome) => {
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
}
