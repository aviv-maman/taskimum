import { execFileSync, spawnSync } from "node:child_process";

const current = spawnSync("git", ["config", "--get", "core.hooksPath"], { encoding: "utf8" });
if (current.status !== 1 && current.stdout.trim() !== ".githooks") {
  process.stderr.write(
    "Check your existing Git hooks path before replacing it. See CONTRIBUTING.md.\n",
  );
  process.exitCode = 1;
} else {
  execFileSync("git", ["config", "--local", "core.hooksPath", ".githooks"]);
}
