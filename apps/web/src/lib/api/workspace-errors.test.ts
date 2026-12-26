import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { workspaceErrors } from "./workspace-errors";

test("only allowed workspace field and code pairs survive the matching response", () => {
  const conflict = { code: "FIELD_CONFLICT", field: "name" };
  const validation = { code: "custom", field: "timeZone.value" };
  const errors = [
    { ...conflict, value: "private" },
    { code: "FIELD_CONFLICT", field: "user" },
    { code: "unknown", field: "name" },
    validation,
    null,
  ];
  assert.deepEqual(workspaceErrors(409, "CONFLICT", errors), [conflict]);
  assert.deepEqual(workspaceErrors(400, "VALIDATION_ERROR", errors), [validation]);
  assert.deepEqual(workspaceErrors(403, "CONFLICT", errors), []);
  assert.deepEqual(workspaceErrors(409, "SESSION_CHANGED", errors), []);
});
