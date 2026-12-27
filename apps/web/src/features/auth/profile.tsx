"use client";
import { type FC, useEffect, useState } from "react";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Button } from "@astryxdesign/core/Button";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack, StackItem } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useTranslations } from "next-intl";
import { GuardedLink } from "@/components/guarded-link";
import type { RecoveryCodeStatusResponse } from "@/lib/api/generated/types.gen";
import { finishSetup, saveName } from "./actions";
import { leaveOnboarding, useRecoveryReview, useSession } from "./browser-session";
import { Exit } from "./exit";
import { useFormState } from "./form-state";
import { Notice } from "./notice";
import { Panel } from "./panel";
import { SetupCodes } from "./setup-codes";
import { useUnsavedChanges } from "./use-unsaved-changes";

type ProfileProps = Readonly<{
  isOnboarding?: boolean;
  returnTo?: string;
  status?: RecoveryCodeStatusResponse;
}>;

export const Profile: FC<ProfileProps> = ({ isOnboarding = false, returnTo = "/", status }) => {
  const session = useSession();
  const { user, sessionId } = session;
  const t = useTranslations("Auth");
  const [ready, setReady] = useState(false);
  const [name, setName] = useState(user.name);
  const [feedback, setFeedback] = useState<"invalid" | "saved">();
  const [saved, setSaved] = useState(user.name);
  const [next, setNext] = useState(false);
  const review = useRecoveryReview();

  // Edits to the server-rendered input would be lost before React takes over.
  useEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    if (isOnboarding && review?.target) setNext(true);
  }, [isOnboarding, review]);

  const state = useFormState();

  useUnsavedChanges(saved !== name);

  const handleSave = async (value: string): Promise<void> => {
    const result = await saveName({ expectedSessionId: sessionId, name: value });
    if (!result.ok) {
      state.error(result);

      return;
    }
    setSaved(result.data.name);
    setName(result.data.name);
    if (!isOnboarding) {
      setFeedback("saved");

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
  };

  const handleSubmit = (): void => {
    if (!ready || state.pending || state.submitLimited) return;
    const value = name.trim();
    if (!value || Array.from(value).length > 100) {
      setFeedback("invalid");

      return;
    }
    setFeedback(undefined);
    void state.run(() => handleSave(value));
  };

  return (
    <Panel
      title={t(isOnboarding ? "setup" : "profile")}
      {...(isOnboarding && !user.owner
        ? { step: next ? 1 : 0, steps: [t("name"), t("codes")] }
        : {})}
    >
      {next ? (
        status ? (
          <SetupCodes initial={status} isOnboarding returnTo={returnTo} />
        ) : (
          <Notice message={t("unavailable")} />
        )
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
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
              isDisabled={!ready || state.pending}
              isRequired
              label={t("name")}
              onChange={(value) => {
                setName(value);
                setFeedback(undefined);
              }}
              value={name}
              {...(feedback === "invalid"
                ? { status: { message: t("badName"), type: "error" as const } }
                : {})}
            />
            <Notice message={feedback === "saved" ? t("profileSaved") : state.message} />
            <Button
              isDisabled={!ready || state.submitLimited}
              isLoading={state.pending}
              label={t(isOnboarding ? "continue" : "save")}
              type="submit"
              variant="primary"
            />
          </FormLayout>
        </form>
      )}
      {!isOnboarding ? (
        <GuardedLink href="/settings/security" prefetch={false}>
          {t("sessionsLink")}
        </GuardedLink>
      ) : null}
      <Exit isDirty={saved !== name} />
    </Panel>
  );
};
