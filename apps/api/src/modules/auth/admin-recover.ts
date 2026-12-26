import { stderr, stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { readEnv } from "../../config/env.ts";
import { recoverOwner } from "./owner-recovery.ts";

async function run(): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY || process.argv.length !== 2)
    throw new Error("Interactive server terminal required");
  const output = new Writable({
    write(_chunk, _encoding, done): void {
      done();
    },
  });
  const prompt = createInterface({ historySize: 0, input: stdin, output, terminal: true });
  const abort = new AbortController();
  prompt.on("SIGINT", () => abort.abort());
  prompt.on("close", () => abort.abort());

  async function ask(label: string): Promise<string> {
    stdout.write(label);
    const value = await prompt.question("", { signal: abort.signal });
    stdout.write("\n");

    return value;
  }
  try {
    if (
      !(await recoverOwner(readEnv(), abort.signal, ask, (text) => {
        stderr.write(text);
      }))
    )
      process.exitCode = 1;
  } finally {
    prompt.close();
  }
}
run().catch(() => {
  stderr.write(
    "Owner recovery requires an authorized interactive server terminal and a configured API.\n",
  );
  process.exitCode = 1;
});
