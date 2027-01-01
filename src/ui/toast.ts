import { createElement } from "./dom";
import { createIcon } from "./icons";

/** How long messages are shown, in ms */
const DURATION = { success: 3500, error: 9000 };

/**
 * Show a short message that disappears by itself
 */
export function showToast(message: string, kind: keyof typeof DURATION = "success"): void {
  const closeButton = createElement(
    "button",
    { type: "button", class: "icon-button", "aria-label": "Close message" },
    createIcon("close")
  );
  const toast = createElement(
    "div",
    { class: `toast show toast-${kind}`, role: kind === "error" ? "alert" : "status" },
    createElement("div", { class: "toast-body" }, message),
    closeButton
  );
  const container = document.getElementById("toasts") ?? document.body;
  closeButton.addEventListener("click", () => toast.remove());
  container.append(toast);
  setTimeout(() => toast.remove(), DURATION[kind]);
}
