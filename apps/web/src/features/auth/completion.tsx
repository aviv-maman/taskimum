"use client";
import { type FC, type ReactNode, useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";
import { Boundary } from "./boundary";
import { Codes } from "./codes";
import { CompletionContext, type Outcome } from "./completion-state";
import { Notice } from "./notice";
import { Panel } from "./panel";

type CompletionProps = Readonly<{ children: ReactNode }>;

// The initiating page can unmount when the Server Action expires its cookie.
export const Completion: FC<CompletionProps> = ({ children }) => {
  const [outcome, show] = useState<Outcome>();
  const [announce, setAnnounce] = useState(false);
  const t = useTranslations("Auth");

  // A cookie change can replace the original card. Mount the new status empty first.
  useEffect(() => {
    if (!outcome || outcome.kind === "updated") return;
    const frame = requestAnimationFrame(() => setAnnounce(true));

    return () => cancelAnimationFrame(frame);
  }, [outcome]);

  if (!outcome) return <CompletionContext value={show}>{children}</CompletionContext>;

  const handleSignIn = (): void => location.replace("/sign-in?existing=1");
  const interrupted = outcome.kind === "unknown";

  return (
    <Boundary session={null}>
      <Panel
        isOutcome={interrupted}
        title={t(
          interrupted ? "interruptedChange" : outcome.kind === "updated" ? "complete" : "signIn",
        )}
      >
        {outcome.kind === "updated" && outcome.set ? (
          <Codes isPending={false} onSave={handleSignIn} set={outcome.set} />
        ) : (
          <>
            {outcome.kind !== "updated" ? (
              <Notice isWarning message={announce ? t(outcome.kind) : ""} />
            ) : null}
            <Button label={t("existing")} onClick={handleSignIn} />
            {interrupted ? (
              <Button
                label={t("returnRecovery")}
                onClick={() => location.replace("/sign-in?recovery=1")}
              />
            ) : null}
          </>
        )}
      </Panel>
    </Boundary>
  );
};
