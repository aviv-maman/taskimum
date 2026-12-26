import { historyPosition } from "@/lib/history";

// Without Navigation API indices, number the router's entries before it installs
// its own history handlers. Replacing an entry must retain its position.
if (window.navigation?.currentEntry?.index === undefined) {
  for (const method of ["pushState", "replaceState"] as const) {
    const write = history[method].bind(history);
    history[method] = (state: unknown, title, url) => {
      if (!state || typeof state !== "object" || Object.getPrototypeOf(state) !== Object.prototype)
        return write(state, title, url);
      const taskimumPosition = historyPosition() + (method === "pushState" ? 1 : 0);
      write({ ...state, taskimumPosition }, title, url);
    };
  }
}

// Register before the App Router so a dirty form can restore its history entry
// before the router unmounts it. The browser has already committed the URL.
window.addEventListener(
  "popstate",
  (event) => {
    const traversal = new Event("taskimum:traverse", { cancelable: true });
    if (!window.dispatchEvent(traversal)) event.stopImmediatePropagation();
  },
  true,
);
