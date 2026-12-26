import { eq } from "drizzle-orm";
import { applicationSettings } from "../../db/schema/application-settings.ts";
import type { Budget } from "./auth.repository.ts";
import type { SessionDatabase } from "./session.repository.ts";

type Tx = Parameters<Budget["beforeStatement"]>[0];

export async function readSettings(
  db: SessionDatabase | Tx,
  lock = false,
): Promise<{ mode: "disabled" | "open"; owner: string }> {
  const query = db
    .select({ mode: applicationSettings.registrationMode, owner: applicationSettings.ownerUserId })
    .from(applicationSettings)
    .where(eq(applicationSettings.id, 1));
  const [settings] = await (lock ? query.for("update") : query);
  if (!settings) throw new Error("Missing application settings");

  return settings;
}

export async function saveMode(
  tx: Tx,
  registrationMode: "open" | "disabled",
  updatedAt: string,
): Promise<void> {
  const [saved] = await tx
    .update(applicationSettings)
    .set({ registrationMode, updatedAt })
    .where(eq(applicationSettings.id, 1))
    .returning({ registrationMode: applicationSettings.registrationMode });
  if (saved?.registrationMode !== registrationMode)
    throw new Error("Registration mode update failed");
}
