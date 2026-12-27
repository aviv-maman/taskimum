"use client";
import { type FC, type ReactNode, useState } from "react";
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { useTranslations } from "next-intl";
import type {
  ListSessionsResponse,
  RecoveryCodeStatusResponse,
} from "@/lib/api/generated/types.gen";
import { revoke } from "./actions";
import { usePrivateOverlay, useSession } from "./browser-session";
import { EmailChange } from "./email-change";
import { Exit } from "./exit";
import { useFormState } from "./form-state";
import { Notice } from "./notice";
import { Panel } from "./panel";
import { SetupCodes } from "./setup-codes";

type SecurityProps = Readonly<{
  activity: ReactNode;
  sessions: ListSessionsResponse;
  status?: RecoveryCodeStatusResponse;
}>;

export const Security: FC<SecurityProps> = ({ activity, sessions, status }) => {
  const session = useSession();
  const t = useTranslations("Auth");
  const [change, setChange] = useState(false);
  const [target, setTarget] = usePrivateOverlay<{ id: string; device: string } | undefined>(
    undefined,
  );
  const [ending, setEnding] = useState<string>();
  const state = useFormState();

  const handleEnd = async (id: string): Promise<void> => {
    setTarget(undefined);
    setEnding(id);
    const result = await revoke(id, { confirmed: true });
    if (!result.ok) {
      state.setMessage(t("revokeUnknown"));

      return;
    }
    location.reload();
  };

  if (change) return <EmailChange onReturn={() => setChange(false)} session={session} />;

  return (
    <Panel title={t("security")}>
      <Text as="p">{session.user.email}</Text>
      <Button label={t("change")} onClick={() => setChange(true)} />
      {!session.user.owner && status ? <SetupCodes initial={status} isOnboarding={false} /> : null}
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
          if (target) void state.run(() => handleEnd(target.id), t("revokeUnknown"));
        }}
        onOpenChange={(open) => {
          if (!open) setTarget(undefined);
        }}
        title={t("revoke")}
      />
      <Notice isWarning message={state.message} />
      {state.message ? <Button label={t("check")} onClick={() => location.reload()} /> : null}
      <Exit isGlobal />
      {activity}
    </Panel>
  );
};
