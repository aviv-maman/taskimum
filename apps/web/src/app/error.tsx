"use client";
import type { ReactElement } from "react";
import { RetryPanel } from "@/components/retry-panel";

type ErrorPageProps = Readonly<{ retry: () => void }>;

export default function ErrorPage({ retry }: ErrorPageProps): ReactElement {
  return <RetryPanel onRetry={retry} />;
}
