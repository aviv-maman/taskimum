"use client";
import { type FC, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Icon } from "@astryxdesign/core/Icon";
import { VStack } from "@astryxdesign/core/Stack";
import { Text } from "@astryxdesign/core/Text";

type CopyButtonProps = Readonly<{
  label: string;
  value: string;
  successMessage: string;
  failureMessage: string;
  variant?: "label" | "icon";
}>;

type CopyTarget = { value: string; pending: boolean; timer?: number };

export const CopyButton: FC<CopyButtonProps> = ({
  label,
  value,
  successMessage,
  failureMessage,
  variant = "label",
}) => {
  const current = useRef<CopyTarget | null>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "failure">("idle");

  useLayoutEffect(() => {
    const target: CopyTarget = { pending: false, value };
    current.current = target;
    setStatus("idle");

    return () => {
      current.current = null;
      window.clearTimeout(target.timer);
    };
  }, [value]);

  const handleCopy = async (): Promise<void> => {
    const target = current.current;
    if (!target || target.pending) return;
    target.pending = true;
    window.clearTimeout(target.timer);
    setStatus("pending");
    try {
      await navigator.clipboard.writeText(target.value);
      if (current.current !== target) return;
      setStatus("success");
      target.timer = window.setTimeout(() => setStatus("idle"), 2000);
    } catch {
      if (current.current === target) setStatus("failure");
    } finally {
      target.pending = false;
    }
  };

  const compact = variant === "icon";
  const copied = status === "success";

  return (
    <VStack align="start" gap={0}>
      <Button
        icon={<Icon icon={copied ? "check" : "copy"} />}
        isIconOnly={compact}
        isLoading={status === "pending"}
        label={label}
        onClick={handleCopy}
        type="button"
        {...(compact ? { tooltip: label } : {})}
      />
      <Text as="p" role="status">
        {copied ? successMessage : status === "failure" ? failureMessage : ""}
      </Text>
    </VStack>
  );
};
