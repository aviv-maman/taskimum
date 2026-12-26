export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getWebEnv } = await import("./lib/config/env");
    const { WebEnvironmentError } = await import("#env-schema");
    try {
      getWebEnv();
    } catch (error) {
      // Next.js logs a rejected startup hook but can leave the production server running.
      process.stderr.write(
        `${error instanceof WebEnvironmentError ? error.message : "Invalid web configuration"}\n`,
      );
      process.exit(1);
    }
  }
}
