"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { HStack, VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useFormatter, useTranslations } from "next-intl";
import type {
  ListSessionsResponse,
  RecoveryCodeStatusResponse,
} from "@/lib/api/generated/types.gen";
import { finishSetup, revoke, saveName } from "./actions";
import { Exit } from "./browser";
import { leaveOnboarding, useSession } from "./browser-session";
import { SetupCodes } from "./codes";
import { Notice, Panel } from "./form";
import { useFormState } from "./form-state";
import { Identity } from "./identity";

function Avatar({ name, id }: { name: string; id: string }) {
  const parts = name.trim().split(/\s+/);
  const initials = parts
    .filter((_, i) => i === 0 || i === parts.length - 1)
    .map((p) => Array.from(p)[0])
    .join("")
    .toUpperCase();
  const hue = Number.parseInt(id.slice(-5), 16) % 360;
  return (
    <span
      aria-hidden="true"
      className="auth-avatar"
      style={{ backgroundColor: `hsl(${hue} 50% 34%)` }}
    >
      {initials}
    </span>
  );
}

export function Profile({
  onboarding = false,
  returnTo = "/",
  status,
}: {
  onboarding?: boolean;
  returnTo?: string;
  status?: RecoveryCodeStatusResponse;
}) {
  const session = useSession();
  const { user, sessionId } = session;
  const t = useTranslations("Auth");
  const [name, setName] = useState(user.name);
  const [saved, setSaved] = useState(user.name);
  const [next, setNext] = useState(false);
  const state = useFormState();

  async function save() {
    const value = name.trim();
    if (!value || Array.from(value).length > 100) {
      state.setMessage(t("badName"));
      return;
    }
    const result = await saveName({ expectedSessionId: sessionId, name: value });
    if (!result.ok) {
      state.error(result);
      return;
    }
    setSaved(result.data.name);
    setName(result.data.name);
    if (!onboarding) {
      state.setMessage(t("profileSaved"));
      return;
    }
    if (!user.owner) {
      setNext(true);
      return;
    }
    const done = await finishSetup({ expectedSessionId: sessionId });
    if (!done.ok) {
      state.error(done);
      return;
    }
    await leaveOnboarding(sessionId, returnTo);
  }
  return (
    <Panel
      title={t(onboarding ? "setup" : "profile")}
      {...(onboarding && !user.owner ? { step: next ? 1 : 0, steps: [t("name"), t("codes")] } : {})}
    >
      {next ? (
        status ? (
          <SetupCodes initial={status} onboarding returnTo={returnTo} />
        ) : (
          <Notice message={t("unavailable")} />
        )
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void state.run(save);
          }}
        >
          <VStack gap={4}>
            <HStack align="center" gap={3}>
              <Avatar id={user.id} name={name} />
              <Text>{user.email}</Text>
            </HStack>
            <TextInput
              autoComplete="name"
              htmlName="name"
              isRequired
              label={t("name")}
              onChange={setName}
              value={name}
            />
            <Notice message={state.message} />
            <Button
              isLoading={state.pending}
              label={t(onboarding ? "continue" : "save")}
              type="submit"
              variant="primary"
            />
          </VStack>
        </form>
      )}
      {!onboarding ? (
        <Link href="/settings/security" prefetch={false}>
          {t("sessionsLink")}
        </Link>
      ) : null}
      <Exit dirty={saved !== name} />
    </Panel>
  );
}

export function AccountLinks() {
  const t = useTranslations("Auth");
  return (
    <HStack align="center" gap={4} wrap="wrap">
      <Link href="/settings/profile" prefetch={false}>
        {t("profile")}
      </Link>
      <Link href="/settings/security" prefetch={false}>
        {t("sessionsLink")}
      </Link>
      <Exit />
    </HStack>
  );
}

export function Security({
  sessions,
  status,
}: {
  sessions: ListSessionsResponse;
  status?: RecoveryCodeStatusResponse;
}) {
  const session = useSession();
  const t = useTranslations("Auth");
  const format = useFormatter();
  const [change, setChange] = useState(false);
  const [target, setTarget] = useState<string>();
  const state = useFormState();

  async function end(id: string) {
    const result = await revoke(id, { confirmed: true });
    if (!result.ok) {
      state.setMessage(t("revokeUnknown"));
      setTarget(undefined);
      return;
    }
    location.reload();
  }
  if (change) return <Identity onReturn={() => setChange(false)} session={session} />;
  return (
    <Panel title={t("security")}>
      <Text as="p">{session.user.email}</Text>
      <Button label={t("change")} onClick={() => setChange(true)} />
      {!session.user.owner && status ? <SetupCodes initial={status} onboarding={false} /> : null}
      <Heading level={2}>{t("sessions")}</Heading>
      {sessions.map((row) => {
        const device =
          row.browserFamily && row.osFamily
            ? `${row.browserFamily} on ${row.osFamily}`
            : t("device");

        const date = (value: string) =>
          format.dateTime(new Date(value), {
            dateStyle: "medium",
            timeStyle: "short",
            timeZone: "UTC",
          });
        return (
          <VStack key={row.sessionId} gap={2}>
            <Heading level={3}>{device}</Heading>
            <Text>{row.ipAddress}</Text>
            <Text>{t("created", { date: date(row.createdAt) })} UTC</Text>
            <Text>{t("expires", { date: date(row.expiresAt) })} UTC</Text>
            {row.current ? (
              <>
                <Text>{t("current")}</Text>
                <Exit />
              </>
            ) : target === row.sessionId ? (
              <>
                <Text as="p">{t("selectDevice", { device })}</Text>
                <Button
                  isLoading={state.pending}
                  label={t("confirm")}
                  onClick={() => state.run(() => end(row.sessionId), t("revokeUnknown"))}
                  variant="destructive"
                />
                <Button label={t("cancel")} onClick={() => setTarget(undefined)} />
              </>
            ) : (
              <Button label={t("revoke")} onClick={() => setTarget(row.sessionId)} />
            )}
          </VStack>
        );
      })}
      <Notice message={state.message} />
      <Exit all />
    </Panel>
  );
}
