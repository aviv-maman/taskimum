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
  const [name, setName] = useState(user.name);
  const [saved, setSaved] = useState(user.name);
  const [next, setNext] = useState(false);
  const review = useRecoveryReview();

  useEffect(() => {
    if (isOnboarding && review?.target) setNext(true);
  }, [isOnboarding, review]);

  const state = useFormState();

  useUnsavedChanges(saved !== name);

  const handleSave = async (): Promise<void> => {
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
    if (!isOnboarding) {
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
          onSubmit={(e) => {
            e.preventDefault();
            void state.run(handleSave);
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
