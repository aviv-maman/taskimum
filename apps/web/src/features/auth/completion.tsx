"use client";
import { type FC, type ReactNode, useState } from "react";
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
  const t = useTranslations("Auth");
  if (!outcome) return <CompletionContext value={show}>{children}</CompletionContext>;

  const handleSignIn = (): void => location.replace("/sign-in?existing=1");

  return (
    <Boundary session={null}>
      <Panel title={t(outcome.kind === "updated" ? "complete" : "signIn")}>
        {outcome.kind === "updated" && outcome.set ? (
          <Codes isPending={false} onSave={handleSignIn} set={outcome.set} />
        ) : (
          <>
            {outcome.kind !== "updated" ? <Notice isWarning message={t(outcome.kind)} /> : null}
            <Button label={t("existing")} onClick={handleSignIn} />
            {outcome.kind === "unknown" ? (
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
