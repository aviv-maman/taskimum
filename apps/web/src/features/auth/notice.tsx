"use client";
import type { FC } from "react";
import { Banner } from "@astryxdesign/core/Banner";
import { Text } from "@astryxdesign/core/Text";

type NoticeProps = Readonly<{ message: string; isWarning?: boolean }>;

export const Notice: FC<NoticeProps> = ({ message, isWarning = false }) => {
  return (
    <Text as="div" role="status">
      {isWarning && message ? (
        <Banner isDismissable={false} status="warning" title={message} />
      ) : (
        message
      )}
    </Text>
  );
};
