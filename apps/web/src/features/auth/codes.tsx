"use client";

import { useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { useTranslations } from "next-intl";
import type {
  IssueRecoveryCodesResponse as SetData,
  RecoveryCodeStatusResponse as Status,
} from "@/lib/api/generated/types.gen";
import { finishSetup, issueCodes, regenerate, repair } from "./actions";
import { confirmBrowser, leaveOnboarding, useSession } from "./browser-session";
import { Notice } from "./form";
import { useFormState } from "./form-state";
import { Fresh } from "./fresh";

export function Codes({
  set,
  save,
  pending,
}: {
  set: SetData;
  save: () => void;
  pending: boolean;
}) {
  const t = useTranslations("Auth");
  const [message, setMessage] = useState("");
  const text = set.codes.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(t("copied"));
    } catch {
      setMessage(t("copyFailed"));
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "taskimum-recovery-codes.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <VStack gap={3}>
      <Text as="p">{t("private")}</Text>
      <TextArea
        autoComplete="off"
        controlClassName="auth-codes"
        hasSpellCheck={false}
        isLabelHidden
        isReadOnly
        label={t("codes")}
        onFocus={({ currentTarget }) => {
          // WebKit places the caret after keyboard focus handlers finish.
          requestAnimationFrame(() => {
            if (document.activeElement === currentTarget) currentTarget.select();
          });
        }}
        rows={10}
        value={text}
      />
      <HStack gap={2} wrap="wrap">
        <Button label={t("copy")} onClick={copy} />
        <Button label={t("download")} onClick={download} />
      </HStack>
      {message ? <Notice message={message} /> : null}
      <Button isLoading={pending} label={t("saved")} onClick={save} variant="primary" />
    </VStack>
  );
}

export function SetupCodes({
  initial,
  onboarding,
  returnTo = "/",
}: {
  initial: Status;
  onboarding: boolean;
  returnTo?: string;
}) {
  const t = useTranslations("Auth");
  const { sessionId } = useSession();
  const state = useFormState();
  const [set, setCodes] = useState<SetData>();
  const [confirmation, setConfirmation] = useState<Status>();
  const changed =
    confirmation &&
    (confirmation.status !== initial.status ||
      (confirmation.status === "complete" &&
        initial.status === "complete" &&
        confirmation.setVersion !== initial.setVersion));
  const [fresh, setFresh] = useState(false);
  const [stale, setStale] = useState(false);
  const first = initial.status === "unissued";
  const broken = initial.status === "inconsistent";
  const uncertain = t(first ? "newUnknown" : "replaceUnknown");

  function discard() {
    setCodes(undefined);
    setConfirmation(undefined);
    setStale(true);
  }

  async function generate() {
    const selected = confirmation ?? initial;
    const result = await (first
      ? issueCodes({ expectedSessionId: sessionId })
      : selected.status === "complete"
        ? regenerate({ confirmed: true, expectedSetVersion: selected.setVersion })
        : repair({ confirmed: true, expectedSessionId: sessionId })
    ).catch(() => undefined);
    if (!result) {
      discard();
      state.setMessage(uncertain);
      return;
    }
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") {
        setFresh(true);
        return;
      }
      if (result.status >= 500 || result.status === 409 || result.status === 401) discard();
      state.error(result, uncertain);
      return;
    }
    setConfirmation(undefined);
    if (!(await confirmBrowser(sessionId))) {
      discard();
      state.setMessage(t("lost"));
      return;
    }
    setCodes(result.data);
  }

  async function complete() {
    if (!onboarding) {
      setCodes(undefined);
      location.reload();
      return;
    }
    const expectedSetVersion =
      set?.setVersion ?? (initial.status === "complete" ? initial.setVersion : null);
    if (!expectedSetVersion) return;
    const result = await finishSetup({ expectedSessionId: sessionId, expectedSetVersion });
    if (!result.ok) {
      if (result.status === 409 || result.status === 401) discard();
      state.error(result);
      return;
    }
    setCodes(undefined);
    await leaveOnboarding(sessionId, returnTo);
  }
  return (
    <VStack gap={3}>
      <Heading level={2}>{t("codes")}</Heading>
      <Text as="p">{t("setupWarning")}</Text>
      {stale || changed ? (
        <Button label={t("check")} onClick={() => location.reload()} />
      ) : set ? (
        <Codes pending={state.pending} save={() => state.run(complete)} set={set} />
      ) : confirmation ? (
        <>
          <Text as="p">{t(broken ? "repairWarning" : "replaceWarning")}</Text>
          <Button
            isLoading={state.pending}
            label={t("newSet")}
            onClick={() => state.run(generate, uncertain)}
            variant="destructive"
          />
          <Button
            isDisabled={state.pending}
            label={t("cancel")}
            onClick={() => setConfirmation(undefined)}
          />
        </>
      ) : (
        <>
          {broken ? <Text as="p">{t("inconsistent")}</Text> : null}
          {onboarding && initial.status === "complete" ? (
            <Button
              isLoading={state.pending}
              label={t("resume")}
              onClick={() => state.run(complete)}
              variant="primary"
            />
          ) : null}
          <Button
            isLoading={state.pending}
            label={t(first ? "generate" : "replace")}
            onClick={() => (first ? state.run(generate, uncertain) : setConfirmation(initial))}
            variant={first ? "primary" : "secondary"}
          />
        </>
      )}
      <Notice message={changed ? t("staleSet") : state.message} />
      {fresh ? (
        <Fresh
          close={(outcome) => {
            setFresh(false);
            if (outcome !== "fresh") setConfirmation(undefined);
            if (outcome) state.setMessage(t(outcome));
          }}
        />
      ) : null}
    </VStack>
  );
}
