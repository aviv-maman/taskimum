import assert from "node:assert/strict";

// Only preloaded by the disposable push check. Fail authentication after the wrapper's check.
if (process.argv[1]?.endsWith("bin.cjs")) {
  assert.equal(process.env.PGAPPNAME, "taskimum-migrations");
  assert.equal(process.env.PGTARGETSESSIONATTRS, "primary");
  if (process.env.PUSH_KEY === "connection-error") {
    const url = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
    url.password = "incorrect";
    process.env.MIGRATION_DATABASE_URL = url.href;
  }
}

// Drive Kit's own terminal prompts.
for (const stream of [process.stdin, process.stdout]) {
  Object.defineProperty(stream, "isTTY", { value: true });
}
process.stdin.setRawMode = (enabled) => {
  if (enabled) {
    setImmediate(() => {
      const key = process.env.PUSH_KEY;
      if (key === "yes") process.stdin.emit("keypress", "", { name: "down" });
      process.stdin.emit("keypress", "", { name: key === "escape" ? "escape" : "return" });
    });
  }
  return process.stdin;
};
