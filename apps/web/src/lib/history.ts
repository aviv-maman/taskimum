export function historyPosition(): number {
  const index = window.navigation?.currentEntry?.index;
  if (index !== undefined) return index;
  const position: unknown = history.state?.taskimumPosition;

  return typeof position === "number" && Number.isSafeInteger(position) ? position : 0;
}
