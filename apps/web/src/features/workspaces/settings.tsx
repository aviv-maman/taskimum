"use client";
import { type FC, type ReactElement, useMemo, useRef, useState } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { Selector } from "@astryxdesign/core/Selector";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import { GuardedLink } from "@/components/guarded-link";
import {
  isCurrentSession,
  observeBrowser,
  reset,
  useBoundary,
  useSession,
} from "@/features/auth/browser-session";
import { Exit } from "@/features/auth/exit";
import { useFormState } from "@/features/auth/form-state";
import { Notice } from "@/features/auth/notice";
import { Panel } from "@/features/auth/panel";
import { useUnsavedChanges } from "@/features/auth/use-unsaved-changes";
import type { UpdateWorkspaceData, Workspace } from "@/lib/api/generated/types.gen";
import { readWorkspace, saveWorkspace } from "./actions";
import { nameIssue } from "./validation";

type Field = "name" | "timeZone";
const fields = ["name", "timeZone"] as const;

function zones(saved: string, draft: string, conflict?: string): string[] {
  const values = new Set(["UTC", saved, draft, ...Intl.supportedValuesOf("timeZone")]);
  if (conflict) values.add(conflict);
  for (let i = -14; i <= 12; i++) if (i) values.add(`Etc/GMT${i > 0 ? "+" : ""}${i}`);

  return [...values].sort();
}

type WorkspaceSettingsProps = Readonly<{ initial: Workspace }>;

export const WorkspaceSettings: FC<WorkspaceSettingsProps> = ({ initial }) => {
  const t = useTranslations("Workspace");
  const auth = useTranslations("Auth");
  const projects = useTranslations("Projects");
  const { sessionId } = useSession();
  const state = useFormState();
  const { overlayVersion, retry } = useBoundary();
  const [original, setOriginal] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [conflicts, setConflicts] = useState<Partial<Record<Field, string>>>({});
  const nameInput = useRef<HTMLInputElement>(null);
  const zoneTrigger = useRef<HTMLElement>(null);
  const options = useMemo(
    () => zones(original.timeZone, draft.timeZone, conflicts.timeZone),
    [original.timeZone, draft.timeZone, conflicts.timeZone],
  );
  const [zoneError, setZoneError] = useState(false);
  const issue = nameIssue(draft.name);
  const dirty = fields.some((field) => draft[field] !== original[field]);
  const unresolved = Object.keys(conflicts).length > 0;
  const disabled = !dirty || state.pending || unresolved || issue !== undefined || zoneError;

  useUnsavedChanges(dirty || unresolved);

  function handleRestore(value: Workspace): void {
    setDraft(value);
    setOriginal(value);
    setConflicts({});
    setZoneError(false);
    state.setMessage("");
  }

  function handleEdit(field: Field, value: string): void {
    setDraft({ ...draft, [field]: value });
    if (field === "timeZone") setZoneError(false);
    state.setMessage("");
  }

  function review(field: Field): ReactElement | null {
    const value = conflicts[field];
    if (value === undefined) return null;

    function handleResolve(keep: boolean): void {
      setOriginal({ ...original, [field]: value });
      if (!keep) setDraft({ ...draft, [field]: value });
      const remaining = { ...conflicts };
      delete remaining[field];
      setConflicts(remaining);
      const target = field === "name" ? nameInput : zoneTrigger;
      target.current?.focus({ preventScroll: true });
      state.setMessage("");
    }

    return (
      <Banner
        aria-label={t(field)}
        collapsible={false}
        isDismissable={false}
        role="group"
        status="warning"
        title={t("conflict", { value })}
      >
        <HStack gap={2} wrap="wrap">
          <Button label={t("use")} onClick={() => handleResolve(false)} type="button" />
          <Button label={t("keep")} onClick={() => handleResolve(true)} type="button" />
        </HStack>
      </Banner>
    );
  }

  async function handleSave(body: UpdateWorkspaceData["body"]): Promise<void> {
    const result = await saveWorkspace(sessionId, initial.slug, body);
    if (!isCurrentSession(sessionId)) return;
    const latest =
      !result.ok && result.code === "CONFLICT" && result.errors?.length
        ? await readWorkspace(sessionId, initial.slug)
        : undefined;
    if (!isCurrentSession(sessionId)) return;
    const observed = await observeBrowser();
    if (!isCurrentSession(sessionId)) return;
    if (observed === undefined) {
      retry();
      state.setMessage(auth("unavailable"));

      return;
    }
    if (observed?.sessionId !== sessionId) {
      reset();
      if (observed) location.replace("/");
      else location.reload();

      return;
    }
    if (result.ok) {
      handleRestore(result.data);
      state.setMessage(t("saved"));
    } else if (latest) {
      if (!latest.ok) {
        state.error(latest);

        return;
      }
      const incoming: Partial<Record<Field, string>> = {};
      for (const detail of result.errors ?? []) {
        if (detail.code === "FIELD_CONFLICT") incoming[detail.field] = latest.data[detail.field];
      }
      setConflicts(incoming);
      state.setMessage(t("review"));
    } else {
      setZoneError(result.errors?.some((detail) => detail.field === "timeZone.value") ?? false);
      state.error(result);
    }
  }

  return (
    <Panel title={t("title")}>
      <form
        aria-label={t("title")}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (disabled) return;
          const changes: UpdateWorkspaceData["body"] = {};
          for (const field of fields) {
            if (original[field] !== draft[field])
              changes[field] = { original: original[field], value: draft[field] };
          }
          if (event.currentTarget.contains(document.activeElement))
            event.currentTarget.focus({ preventScroll: true });
          void state.run(() => handleSave(changes));
        }}
        tabIndex={-1}
      >
        <FormLayout>
          <VStack gap={2}>
            <TextInput
              ref={nameInput}
              htmlName="name"
              isDisabled={state.pending}
              isRequired
              label={t("name")}
              onChange={(value) => handleEdit("name", value)}
              value={draft.name}
              {...(issue ? { status: { message: t(issue), type: "error" as const } } : {})}
            />
            {review("name")}
          </VStack>
          <VStack gap={2}>
            <Selector
              key={overlayVersion}
              ref={zoneTrigger}
              description={t("hint")}
              emptySearchText={t("empty")}
              hasSearch
              isDisabled={state.pending}
              label={t("timeZone")}
              onChange={(value) => {
                if (value) handleEdit("timeZone", value);
              }}
              options={options}
              searchPlaceholder={t("search")}
              value={draft.timeZone}
              {...(zoneError
                ? { status: { message: t("zoneError"), type: "error" as const } }
                : {})}
            />
            {review("timeZone")}
          </VStack>
          <Notice message={state.pending ? t("saving") : state.message} />
          <HStack gap={2} wrap="wrap">
            <Button isDisabled={disabled} label={t("save")} type="submit" variant="primary" />
            <Button
              isDisabled={state.pending}
              label={auth("cancel")}
              onClick={() => handleRestore(original)}
              type="button"
            />
          </HStack>
        </FormLayout>
      </form>
      <Divider />
      <GuardedLink href="/" prefetch={false}>
        {projects("title")}
      </GuardedLink>
      <Exit isDirty={dirty || unresolved} />
    </Panel>
  );
};
