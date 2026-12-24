import { pgEnum } from "drizzle-orm/pg-core";

export const registrationMode = pgEnum("registration_mode", ["open", "disabled"]);
