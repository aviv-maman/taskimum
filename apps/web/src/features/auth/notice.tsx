"use client";
import type { FC } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Text } from "@astryxdesign/core/Text";

type NoticeProps = Readonly<{ message: string; isWarning?: boolean }>;

export const Notice: FC<NoticeProps> = ({ message, isWarning = false }) => {
  if (isWarning && message)
    return <Banner isDismissable={false} role="status" status="warning" title={message} />;

  return (
    <Text as="p" role="status">
      {message}
    </Text>
  );
};
