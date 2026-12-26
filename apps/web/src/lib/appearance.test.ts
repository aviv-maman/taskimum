import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { appearanceScope, storedAppearance } from "./appearance";

test("appearance cookies have host-only scope and ignore unknown preferences", () => {
  for (const [origin, secure, name] of [
    ["http://test.taskimum.localhost:3100", false, "taskimum.appearance"],
    ["https://example.test", true, "__Host-taskimum.appearance"],
  ] as const) {
    assert.deepEqual(appearanceScope(origin), {
      httpOnly: true,
      name,
      path: "/",
      sameSite: "lax",
      secure,
    });
  }
  for (const value of [undefined, "DARK", "dark;", "invalid", null, {}])
    assert.equal(storedAppearance(value), "system");
  for (const value of ["light", "dark"]) assert.equal(storedAppearance(value), value);
});
