import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { blockedCache, deviceLabels } from "./security-events.ts";

test("blocked events expire from the first attempt, independently per IP", () => {
  let now = 0;
  const entries = blockedCache(() => now);
  try {
    assert(entries.admit("192.0.2.1"));
    now = 899_999;
    assert(!entries.admit("192.0.2.1"));
    assert(entries.admit("192.0.2.2"));
    now++;
    assert(entries.admit("192.0.2.1"));
    assert(!entries.admit("192.0.2.2"));
    for (let i = 0; i < 1000; i++) entries.admit(`2001:db8::${i}`);
    assert(entries.admit("192.0.2.2"));
    entries.close();
    assert(entries.admit("192.0.2.2"));
  } finally {
    entries.close();
  }
});
test("device labels discard unsupported agents and respect overlapping tokens", () => {
  assert.deepEqual(deviceLabels("unrecognized"), { browserFamily: null, osFamily: null });
  assert.deepEqual(deviceLabels("Linux Android Chrome/12 Safari/3"), {
    browserFamily: "Chrome",
    osFamily: "Android",
  });
  assert.deepEqual(deviceLabels("iPhone Macintosh Safari/1"), {
    browserFamily: "Safari",
    osFamily: "iOS",
  });
});

test("device families are independent and exclude versions and arbitrary strings", () => {
  for (const [agent, browserFamily, osFamily] of [
    ["Windows NT Chrome/99 Safari/1 Edg/8", "Edge", "Windows"],
    ["Linux Android Firefox/4 Chrome/8", "Firefox", "Android"],
    ["Macintosh Safari/12", "Safari", "macOS"],
    ["  Linux  ", null, "Linux"],
    ["  Firefox/101  ", "Firefox", null],
    ["", null, null],
    ["??? Model-Agent/123", null, null],
    ["x".repeat(65), null, null],
  ] as const) {
    assert.deepEqual(deviceLabels(agent), { browserFamily, osFamily });
  }
});
