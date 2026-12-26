"use client";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { useTranslations } from "next-intl";
import { GuardedLink } from "@/components/guarded-link";
import type {
  ListSessionsResponse,
  RecoveryCodeStatusResponse,
} from "@/lib/api/generated/types.gen";
import { finishSetup, revoke, saveName } from "./actions";
import { Exit } from "./browser";
import { leaveOnboarding, RecoveryReview, usePrivateOverlay, useSession } from "./browser-session";
import { SetupCodes } from "./codes";
import { Notice, Panel } from "./form";
import { useFormState } from "./form-state";
import { Identity } from "./identity";
import { useUnsavedChanges } from "./use-unsaved-changes";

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
  const review = useContext(RecoveryReview);
  useEffect(() => {
    if (onboarding && review?.target) setNext(true);
  }, [onboarding, review]);
  const state = useFormState();

  useUnsavedChanges(saved !== name);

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
          <FormLayout>
            <HStack align="center" gap={3}>
              <Avatar
                aria-hidden="true"
                data-testid="profile-avatar"
                name={name}
                size="lg"
                tooltip={false}
              />
              <StackItem size="fill">
                <Text>{user.email}</Text>
              </StackItem>
            </HStack>
            <TextInput
              autoComplete="name"
              htmlName="name"
              isDisabled={state.pending}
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
          </FormLayout>
        </form>
      )}
      {!onboarding ? (
        <GuardedLink href="/settings/security" prefetch={false}>
          {t("sessionsLink")}
        </GuardedLink>
      ) : null}
      <Exit dirty={saved !== name} />
    </Panel>
  );
}

export function AccountLinks() {
  const t = useTranslations("Auth");
  const { user } = useSession();
  return (
    <HStack align="center" gap={4} wrap="wrap">
      <GuardedLink href="/settings/profile" prefetch={false}>
        {t("profile")}
      </GuardedLink>
      <GuardedLink href="/settings/security" prefetch={false}>
        {t("sessionsLink")}
      </GuardedLink>
      {user.owner ? (
        <GuardedLink href="/admin" prefetch={false}>
          {t("administration")}
        </GuardedLink>
      ) : null}
      <Exit />
    </HStack>
  );
}

export function Security({
  activity,
  sessions,
  status,
}: {
  activity: ReactNode;
  sessions: ListSessionsResponse;
  status?: RecoveryCodeStatusResponse;
}) {
  const session = useSession();
  const t = useTranslations("Auth");
  const [change, setChange] = useState(false);
  const [target, setTarget] = usePrivateOverlay<{ id: string; device: string } | undefined>(
    undefined,
  );
  const [ending, setEnding] = useState<string>();
  const state = useFormState();

  async function end(id: string) {
    setTarget(undefined);
    setEnding(id);
    const result = await revoke(id, { confirmed: true });
    if (!result.ok) {
      state.setMessage(t("revokeUnknown"));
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

        return (
          <VStack key={row.sessionId} gap={2}>
            <Heading level={3}>{device}</Heading>
            <MetadataList columns={1} label={{ position: "top" }}>
              <MetadataListItem label={t("ipAddress")}>
                {row.ipAddress ?? t("missingIp")}
              </MetadataListItem>
              <MetadataListItem label={t("created")}>
                <Timestamp
                  format="date_time"
                  hasTooltip={false}
                  isTimezoneShown
                  timezoneID="UTC"
                  value={row.createdAt}
                />
              </MetadataListItem>
              <MetadataListItem label={t("expires")}>
                <Timestamp
                  format="date_time"
                  hasTooltip={false}
                  isTimezoneShown
                  timezoneID="UTC"
                  value={row.expiresAt}
                />
              </MetadataListItem>
            </MetadataList>
            {row.current ? (
              <>
                <Text>{t("current")}</Text>
                <Exit />
              </>
            ) : (
              <Button
                isDisabled={!!state.message || (state.pending && ending !== row.sessionId)}
                isLoading={state.pending && ending === row.sessionId}
                label={t("revoke")}
                onClick={() => setTarget({ device, id: row.sessionId })}
              />
            )}
          </VStack>
        );
      })}
      <AlertDialog
        actionLabel={t("confirm")}
        actionVariant="destructive"
        cancelLabel={t("cancel")}
        description={t("selectDevice", { device: target?.device ?? t("device") })}
        isOpen={!!target}
        onAction={() => {
          if (target) void state.run(() => end(target.id), t("revokeUnknown"));
        }}
        onOpenChange={(open) => {
          if (!open) setTarget(undefined);
        }}
        title={t("revoke")}
      />
      <Notice message={state.message} warning />
      {state.message ? <Button label={t("check")} onClick={() => location.reload()} /> : null}
      <Exit all />
      {activity}
    </Panel>
  );
}
