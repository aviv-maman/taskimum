"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { Divider } from "@astryxdesign/core/Divider";
import { Selector } from "@astryxdesign/core/Selector";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import { Exit } from "@/features/auth/browser";
import {
  isCurrentSession,
  observeBrowser,
  reset,
  useSession,
} from "@/features/auth/browser-session";
import { Notice, Panel } from "@/features/auth/form";
import { useFormState } from "@/features/auth/form-state";
import type { UpdateWorkspaceData, Workspace } from "@/lib/api/generated/types.gen";
import { historyPosition } from "@/lib/history";
import { readWorkspace, saveWorkspace } from "./actions";
import { nameIssue } from "./validation";

type Field = "name" | "timeZone";
const fields = ["name", "timeZone"] as const;

function zones(current: string) {
  const values = new Set(["UTC", current, ...Intl.supportedValuesOf("timeZone")]);
  for (let i = -14; i <= 12; i++) if (i) values.add(`Etc/GMT${i > 0 ? "+" : ""}${i}`);
  return [...values].sort();
}

export function WorkspaceSettings({ initial }: { initial: Workspace }) {
  const t = useTranslations("Workspace");
  const auth = useTranslations("Auth");
  const projects = useTranslations("Projects");
  const { sessionId } = useSession();
  const state = useFormState();
  const [original, setOriginal] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [conflicts, setConflicts] = useState<Partial<Record<Field, string>>>({});
  const [options] = useState(() => zones(initial.timeZone));
  const [zoneError, setZoneError] = useState(false);
  const issue = nameIssue(draft.name);
  const dirty = fields.some((field) => draft[field] !== original[field]);
  const unresolved = Object.keys(conflicts).length > 0;
  const disabled = !dirty || state.pending || unresolved || issue !== undefined || zoneError;

  useEffect(() => {
    if (!dirty && !unresolved) return;

    function warn(event: BeforeUnloadEvent) {
      if (isCurrentSession(sessionId)) event.preventDefault();
    }
    const path = location.pathname;
    let index = historyPosition();
    let restoring = false;

    function traverse(event: Event) {
      if (!isCurrentSession(sessionId)) return;
      if (location.pathname === path) {
        index = historyPosition();
        if (restoring) {
          restoring = false;
          event.preventDefault();
        }
        return;
      }
      if (window.confirm(t("leave"))) return;
      event.preventDefault();
      restoring = true;
      const current = historyPosition();
      if (index !== current) history.go(index - current);
      else history.forward();
    }

    window.addEventListener("beforeunload", warn);
    window.addEventListener("taskimum:traverse", traverse);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("taskimum:traverse", traverse);
    };
  }, [dirty, unresolved, sessionId, t]);

  function restore(value: Workspace) {
    setDraft(value);
    setOriginal(value);
    setConflicts({});
    setZoneError(false);
    state.setMessage("");
  }

  function edit(field: Field, value: string) {
    setDraft({ ...draft, [field]: value });
    if (field === "timeZone") setZoneError(false);
    state.setMessage("");
  }

  function review(field: Field) {
    const value = conflicts[field];
    if (value === undefined) return null;

    function resolve(keep: boolean) {
      setOriginal({ ...original, [field]: value });
      if (!keep) setDraft({ ...draft, [field]: value });
      const remaining = { ...conflicts };
      delete remaining[field];
      setConflicts(remaining);
      state.setMessage("");
    }

    return (
      <VStack gap={2}>
        <Text as="p">{t("conflict", { value })}</Text>
        <HStack gap={2} wrap="wrap">
          <Button label={t("use")} onClick={() => resolve(false)} type="button" />
          <Button label={t("keep")} onClick={() => resolve(true)} type="button" />
        </HStack>
      </VStack>
    );
  }

  async function save(body: UpdateWorkspaceData["body"]) {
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
      restore(result.data);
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
          void state.run(() => save(changes));
        }}
        tabIndex={-1}
      >
        <VStack gap={5}>
          <VStack gap={2}>
            <TextInput
              htmlName="name"
              isDisabled={state.pending}
              isRequired
              label={t("name")}
              onChange={(value) => edit("name", value)}
              value={draft.name}
              {...(issue ? { status: { message: t(issue), type: "error" as const } } : {})}
            />
            {review("name")}
          </VStack>
          <VStack gap={2}>
            <Selector
              description={t("hint")}
              emptySearchText={t("empty")}
              hasSearch
              isDisabled={state.pending}
              label={t("timeZone")}
              onChange={(value) => {
                if (value) edit("timeZone", value);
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
              onClick={() => restore(original)}
              type="button"
            />
          </HStack>
        </VStack>
      </form>
      <Divider />
      <Link
        href="/"
        onNavigate={(event) => {
          if ((dirty || unresolved) && !window.confirm(t("leave"))) event.preventDefault();
        }}
        prefetch={false}
      >
        {projects("title")}
      </Link>
      <Exit dirty={dirty || unresolved} />
    </Panel>
  );
}
