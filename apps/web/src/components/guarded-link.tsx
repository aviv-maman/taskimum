"use client";

import type { ComponentProps } from "react";
import Link from "next/link";

export function GuardedLink({ onNavigate, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      onNavigate={(event) => {
        if (window.dispatchEvent(new Event("taskimum:leave", { cancelable: true })))
          onNavigate?.(event);
        else event.preventDefault();
      }}
    />
  );
}
