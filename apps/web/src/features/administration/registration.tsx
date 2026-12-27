"use client";
import type { FC } from "react";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { HStack } from "@astryxdesign/core/Stack";
import { useTranslations } from "next-intl";
import { isCurrentSession } from "@/features/auth/browser-session";
import { useFormState } from "@/features/auth/form-state";
import { Fresh } from "@/features/auth/fresh";
import { Notice } from "@/features/auth/notice";
import { usePrivateOverlay, useSession } from "@/features/auth/session-context";
import { useUnsavedChanges } from "@/features/auth/use-unsaved-changes";
import { readRegistration, saveRegistration } from "./actions";
import { Administration } from "./administration";
import { useRegistrationDraft } from "./registration-context";

export const Registration: FC = () => {
  const t = useTranslations("Admin");
  const auth = useTranslations("Auth");
  const { sessionId } = useSession();
  const state = useFormState();
  const [fresh, setFresh] = usePrivateOverlay(false);
  const { draft, update } = useRegistrationDraft();
  const { selection, saved } = draft;
  const dirty = selection !== saved || !!draft.conflict;
  useUnsavedChanges(dirty);

  const handleSave = async (): Promise<void> => {
    if (!dirty || !saved || !selection) return;
    const result = await saveRegistration(sessionId, {
      registrationMode: { original: saved, value: selection },
    });
    if (!isCurrentSession(sessionId)) return;
    if (result.ok) {
      const mode = result.data.registrationMode;
      update({ notice: t("saved"), saved: mode, selection: mode });
    } else if (result.code === "REAUTHENTICATION_REQUIRED") setFresh(true);
    else if (result.status === 409) {
      const latest = await readRegistration(sessionId).catch(() => undefined);
      if (!isCurrentSession(sessionId)) return;
      const current = latest?.ok ? latest.data.registrationMode : null;
      update({
        conflict: true,
        notice: current ? t("conflict", { mode: t(current) }) : "",
        saved: current,
        selection,
      });
    } else state.error(result);
  };

  return (
    <Administration page="registration">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void state.run(handleSave);
        }}
      >
        <FormLayout>
          <RadioList
            isDisabled={state.pending || !saved}
            label={t("mode")}
            onChange={(value: string) => {
              if (value === "open" || value === "disabled") {
                state.setMessage("");
                update(
                  draft.conflict ? { ...draft, selection: value } : { saved, selection: value },
                );
              }
            }}
            value={selection ?? ""}
          >
            <RadioListItem description={t("openDetail")} label={t("open")} value="open" />
            <RadioListItem
              description={t("disabledDetail")}
              label={t("disabled")}
              value="disabled"
            />
          </RadioList>
          <Notice
            isWarning={!saved || !!draft.conflict || !!state.message}
            message={saved ? state.message || draft.notice || "" : t("conflictUnavailable")}
          />
          <HStack gap={2} wrap="wrap">
            <Button
              isDisabled={!dirty || !saved}
              isLoading={state.pending}
              label={t("save")}
              type="submit"
              variant="primary"
            />
            <Button
              isDisabled={state.pending || !dirty}
              label={t("cancel")}
              onClick={() => {
                state.setMessage("");
                update({ saved, selection: saved });
              }}
              type="button"
            />
          </HStack>
        </FormLayout>
      </form>
      {fresh ? (
        <Fresh
          onClose={(outcome) => {
            setFresh(false);
            if (outcome)
              update({ ...draft, notice: outcome === "fresh" ? t("review") : auth(outcome) });
          }}
        />
      ) : null}
    </Administration>
  );
};
