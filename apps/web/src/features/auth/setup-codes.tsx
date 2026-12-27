"use client";
import { type FC, useEffect, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { useTranslations } from "next-intl";
import type {
  IssueRecoveryCodesResponse as SetData,
  RecoveryCodeStatusResponse as Status,
} from "@/lib/api/generated/types.gen";
import { finishSetup, issueCodes, regenerate, repair } from "./actions";
import { confirmBrowser, leaveOnboarding } from "./browser-session";
import { Codes } from "./codes";
import { useFormState } from "./form-state";
import { Fresh } from "./fresh";
import { Notice } from "./notice";
import { usePrivateOverlay, useRecoveryReview, useSession } from "./session-context";

type SetupCodesProps = Readonly<{
  initial: Status;
  isOnboarding: boolean;
  returnTo?: string;
}>;

export const SetupCodes: FC<SetupCodesProps> = ({ initial, isOnboarding, returnTo = "/" }) => {
  const t = useTranslations("Auth");
  const { sessionId } = useSession();
  const state = useFormState();
  const [set, setCodes] = useState<SetData>();
  const [confirmation, setConfirmation] = usePrivateOverlay<Status | undefined>(undefined);
  const changed =
    confirmation &&
    (confirmation.status !== initial.status ||
      (confirmation.status === "complete" &&
        initial.status === "complete" &&
        confirmation.setVersion !== initial.setVersion));
  const [fresh, setFresh] = usePrivateOverlay<Status | undefined>(undefined);
  const review = useRecoveryReview();

  useEffect(() => {
    if (!review?.target) return;
    const { target } = review;
    review.update(undefined);
    if (target.status !== "unissued") setConfirmation(target);
    state.setMessage(t("fresh"));
  }, [review, setConfirmation, state.setMessage, t]);

  const [stale, setStale] = useState(false);
  const first = initial.status === "unissued";
  const broken = initial.status === "inconsistent";
  const uncertain = t(first ? "newUnknown" : "replaceUnknown");

  const handleDiscard = (): void => {
    setCodes(undefined);
    setConfirmation(undefined);
    setStale(true);
  };

  const handleGenerate = async (): Promise<void> => {
    const selected = confirmation ?? initial;
    setConfirmation(undefined);
    const result = await (first
      ? issueCodes({ expectedSessionId: sessionId })
      : selected.status === "complete"
        ? regenerate({ confirmed: true, expectedSetVersion: selected.setVersion })
        : repair({ confirmed: true, expectedSessionId: sessionId })
    ).catch(() => undefined);
    if (!result) {
      handleDiscard();
      state.setMessage(uncertain);

      return;
    }
    if (!result.ok) {
      if (result.code === "REAUTHENTICATION_REQUIRED") {
        setFresh(selected);

        return;
      }
      if (result.status >= 500 || result.status === 409 || result.status === 401) handleDiscard();
      state.error(result, uncertain);

      return;
    }
    if (!(await confirmBrowser(sessionId))) {
      handleDiscard();
      state.setMessage(t("lost"));

      return;
    }
    setCodes(result.data);
  };

  const handleComplete = async (): Promise<void> => {
    if (!isOnboarding) {
      setCodes(undefined);
      location.reload();

      return;
    }
    const expectedSetVersion =
      set?.setVersion ?? (initial.status === "complete" ? initial.setVersion : null);
    if (!expectedSetVersion) return;
    const result = await finishSetup({ expectedSessionId: sessionId, expectedSetVersion });
    if (!result.ok) {
      if (result.status === 409 || result.status === 401) handleDiscard();
      state.error(result);

      return;
    }
    setCodes(undefined);
    await leaveOnboarding(sessionId, returnTo);
  };

  return (
    <VStack gap={3}>
      <Heading level={2}>{t("codes")}</Heading>
      <Text as="p">{t("setupWarning")}</Text>
      {stale || changed ? (
        <Button label={t("check")} onClick={() => location.reload()} />
      ) : set ? (
        <Codes isPending={state.pending} onSave={() => state.run(handleComplete)} set={set} />
      ) : (
        <>
          {broken ? <Text as="p">{t("inconsistent")}</Text> : null}
          {isOnboarding && initial.status === "complete" ? (
            <Button
              isLoading={state.pending}
              label={t("resume")}
              onClick={() => state.run(handleComplete)}
              variant="primary"
            />
          ) : null}
          <Button
            isLoading={state.pending}
            label={t(first ? "generate" : "replace")}
            onClick={() =>
              first ? state.run(handleGenerate, uncertain) : setConfirmation(initial)
            }
            variant={first ? "primary" : "secondary"}
          />
        </>
      )}
      <AlertDialog
        actionLabel={t("newSet")}
        actionVariant="destructive"
        cancelLabel={t("cancel")}
        description={t(broken ? "repairWarning" : "replaceWarning")}
        isOpen={!!confirmation && !changed}
        onAction={() => {
          if (confirmation && !changed) void state.run(handleGenerate, uncertain);
        }}
        onOpenChange={(open) => {
          if (!open) setConfirmation(undefined);
        }}
        title={t("replace")}
      />
      <Notice
        isWarning={state.warning || stale || changed === true}
        message={changed ? t("staleSet") : state.message}
      />
      {fresh ? (
        <Fresh
          onClose={(outcome, replacement) => {
            setFresh(undefined);
            if (outcome === "fresh" && replacement) {
              review?.update({ sessionId: replacement, target: fresh });

              return;
            }
            if (outcome) {
              state.setWarning(outcome === "freshUnknown");
              state.setMessage(t(outcome));
            }
          }}
        />
      ) : null}
    </VStack>
  );
};
