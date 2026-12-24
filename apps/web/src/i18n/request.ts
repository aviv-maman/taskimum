import { getRequestConfig } from "next-intl/server";
import messages from "../messages/en.json";

declare module "next-intl" {
  interface AppConfig {
    Locale: "en";
    Messages: typeof messages;
  }
}

export default getRequestConfig(() => ({ locale: "en", messages }));
