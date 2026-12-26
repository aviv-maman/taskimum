"use client";
import { use, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { List, ListItem } from "@astryxdesign/core/List";
import { VStack } from "@astryxdesign/core/Stack";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Timestamp } from "@astryxdesign/core/Timestamp";
import { useTranslations } from "next-intl";
import type { Result } from "@/lib/api/client";
import type { ListSecurityEventsResponse } from "@/lib/api/generated/types.gen";
import { useSession } from "./browser-session";
import { Notice } from "./form";
import { loadActivity } from "./settings-actions";

export function RecentActivity({
  initial,
}: {
  initial: Promise<Result<ListSecurityEventsResponse>>;
}) {
  const [result, update] = useState(use(initial));
  const [pending, setPending] = useState(false);
  const { sessionId } = useSession();
  const t = useTranslations("Activity");
  const auth = useTranslations("Auth");
  async function retry() {
    setPending(true);
    try {
      const next = await loadActivity(sessionId).catch(() => undefined);
      if (next) update(next);
    } finally {
      setPending(false);
    }
  }
  const occurrences = new Map<string, number>();
  return (
    <VStack gap={3}>
      <Heading level={2}>{t("title")}</Heading>
      {result.ok ? (
        <>
          <Text as="p">{t("intro", { days: result.data.retentionDays })}</Text>
          {result.data.events.length === 0 ? (
            <Text>{t("empty")}</Text>
          ) : (
            <List density="compact" edge="flush" hasDividers>
              {result.data.events.map((event) => {
                const number = (occurrences.get(event.createdAt) ?? 0) + 1;
                occurrences.set(event.createdAt, number);
                const device =
                  event.browserFamily && event.osFamily
                    ? `${event.browserFamily} on ${event.osFamily}`
                    : auth("device");
                return (
                  <ListItem
                    key={`${event.createdAt}-${number}`}
                    description={
                      <VStack gap={1}>
                        <Text>
                          {t(event.eventType === "session_revoke" ? "revokedFrom" : "device")} ·{" "}
                          {device}
                        </Text>
                        <Text textWrap="wrap">
                          {auth("ipAddress")} · {event.ipAddress ?? auth("missingIp")}
                        </Text>
                        <Timestamp
                          format="date_time"
                          hasTooltip={false}
                          isTimezoneShown
                          timezoneID="UTC"
                          value={event.createdAt}
                        />
                      </VStack>
                    }
                    label={
                      <Text>
                        {t(event.eventType)} · {t(event.outcome)}
                      </Text>
                    }
                  />
                );
              })}
            </List>
          )}
        </>
      ) : (
        <>
          <Notice message={t("failed")} warning />
          <Button isLoading={pending} label={auth("retry")} onClick={() => void retry()} />
        </>
      )}
    </VStack>
  );
}
