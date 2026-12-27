import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "@playwright/test";
import { useRecoveryReview } from "./browser-session";
import { CompletionContext, useCompletion } from "./completion-state";

function show(): void {}

function CompletionReader(): string {
  return useCompletion() === show ? "provided" : "unexpected";
}

function ReviewReader(): string {
  return useRecoveryReview() === null ? "optional" : "unexpected";
}

test("completion requires its provider at read time", () => {
  expect(() => renderToStaticMarkup(createElement(CompletionReader))).toThrow(
    "Missing completion provider",
  );
});

test("completion returns the provider callback", () => {
  const tree = createElement(CompletionContext, { value: show }, createElement(CompletionReader));
  expect(renderToStaticMarkup(tree)).toBe("provided");
});

test("recovery review is optional outside the account boundary", () => {
  expect(renderToStaticMarkup(createElement(ReviewReader))).toBe("optional");
});
