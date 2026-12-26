"use client";
import type { ComponentProps, FC } from "react";
import Link from "next/link";

type GuardedLinkProps = Readonly<ComponentProps<typeof Link>>;

export const GuardedLink: FC<GuardedLinkProps> = ({ onNavigate, ...props }) => {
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
};
