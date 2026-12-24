"use client";

import { RetryPanel } from "@/components/retry-panel";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return <RetryPanel retry={retry} />;
}
