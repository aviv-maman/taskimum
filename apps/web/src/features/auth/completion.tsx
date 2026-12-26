"use client";

import { type ReactNode, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { useTranslations } from "next-intl";
import { Boundary } from "./browser";
import { Codes } from "./codes";
import { type Outcome, Show } from "./completion-state";
import { Notice, Panel } from "./form";

// The initiating page can unmount when the Server Action expires its cookie.
export function Completion({ children }: { children: ReactNode }) {
  const [outcome, show] = useState<Outcome>();
  const t = useTranslations("Auth");
  if (!outcome) return <Show value={show}>{children}</Show>;

  const next = () => location.replace("/sign-in?existing=1");
  return (
    <Boundary session={null}>
      <Panel title={t(outcome.kind === "updated" ? "complete" : "signIn")}>
        {outcome.kind === "updated" && outcome.set ? (
          <Codes pending={false} save={next} set={outcome.set} />
        ) : (
          <>
            {outcome.kind !== "updated" ? <Notice message={t(outcome.kind)} warning /> : null}
            <Button label={t("existing")} onClick={next} />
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
}
