import { Container } from "../core/Container";
import type { CommandRegistry } from "../core/CommandRegistry";
import { dismissTopLayer, isLayerCapturingKeys } from "../ui/layers";
import { findCommandByKey } from "../ui/shortcuts";
import type { GlobalSettings } from "../utils/GlobalSettings";

/**
 * Controller for keyboard shortcuts: runs the command that a key press belongs to
 */
export class KeyboardController {
  private container: Container;

  constructor(container: Container) {
    this.container = container;
  }

  /**
   * Attach keyboard event listeners
   */
  attachEventListeners(): void {
    document.addEventListener("keydown", this.handleKeyDown);
  }

  /**
   * Handle keyboard events
   */
  private handleKeyDown = (event: KeyboardEvent): void => {
    const isInDialog = event.target instanceof Element && event.target.closest(".modal") !== null;
    if (event.defaultPrevented || isInDialog || this.isEditingInput(event)) {
      return;
    }
    if (event.key === "Escape" && this.leave(event)) {
      event.preventDefault();
      return;
    }
    if (isLayerCapturingKeys()) {
      return;
    }
    this.preventTypeToSelect(event);

    const commands = this.container.get<CommandRegistry>("commands");
    const command = findCommandByKey(commands, event);
    if (!command) {
      return;
    }
    if (!commands.isEnabled(command.id) && this.isUsefulInBrowser(event)) {
      return;
    }
    event.preventDefault();
    if (!this.container.get<GlobalSettings>("settings").isScaled) { // else, an export is running
      commands.execute(command.id);
    }
  };

  /**
   * Whether the browser should handle a key press if the command for it is not available:
   * to scroll, or to copy and paste text. It should not e.g. zoom the whole page or undo
   * what was typed somewhere.
   */
  private isUsefulInBrowser(event: KeyboardEvent): boolean {
    return !(event.ctrlKey || event.metaKey) || ["c", "x", "v"].includes(event.key.toLowerCase());
  }

  /**
   * Close what is open, or leave the field that has the focus
   * @returns false if there is nothing like that, such that Escape is meant for the drawing
   */
  private leave(event: KeyboardEvent): boolean {
    if (dismissTopLayer() || isLayerCapturingKeys()) {
      return true;
    }
    const { target } = event;
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) {
      target.blur();
      return true;
    }
    return false;
  }

  /**
   * Check whether a key press is meant for the input that has the focus.
   *
   * Numeric inputs only get the keys that they can use, such that the other shortcuts
   * keep working, e.g. `f` to capture a frame right after changing its duration.
   */
  private isEditingInput(event: KeyboardEvent): boolean {
    const target = event.target;
    if (
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLSelectElement && event.key.startsWith("Arrow")) ||
      (target instanceof HTMLInputElement &&
        ["text", "search"].includes(target.type))
    ) {
      return true;
    }
    if (!(target instanceof HTMLInputElement) || target.type !== "number") {
      return false;
    }
    const key = event.key.toLowerCase();
    return event.ctrlKey || event.metaKey
      ? ["a", "c", "v", "x", "y", "z"].includes(key)
      : // Digits and signs, and "e" for exponents
        ["backspace", "delete"].includes(key) || key.startsWith("arrow") || /^[^a-df-z]$/.test(key);
  }

  /**
   * Prevent letters from also choosing an option of a focused dropdown, which keeps the
   * focus after use
   */
  private preventTypeToSelect(event: KeyboardEvent): void {
    if (event.target instanceof HTMLSelectElement && /^[a-z]$/i.test(event.key)) {
      event.preventDefault();
    }
  }

  /**
   * Detach keyboard event listeners
   */
  detachEventListeners(): void {
    document.removeEventListener("keydown", this.handleKeyDown);
  }
}
