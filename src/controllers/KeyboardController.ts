import { UIFacade } from "../facades/UIFacade";
import { Container } from "../core/Container";
import type { GlobalSettings } from "../utils/GlobalSettings";

/**
 * Controller for keyboard shortcuts
 * Handles global keyboard events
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
    document.addEventListener("keydown", this.handleKeyDown.bind(this));
  }

  /**
   * Handle keyboard events
   */
  private handleKeyDown(event: KeyboardEvent): void {
    if (
      this.isEditingInput(event) ||
      this.container.get<GlobalSettings>("settings").isScaled // an export is running
    ) {
      return;
    }

    const actionManager = this.container.get<any>("actionManager");
    const modeFactory = this.container.get<any>("modeFactory");
    const ClearSelectionAction = this.container.get<any>(
      "ClearSelectionAction"
    );
    const SelectAllNodesAction = this.container.get<any>(
      "SelectAllNodesAction"
    );
    const InvertSelectionAction = this.container.get<any>(
      "InvertSelectionAction"
    );
    const DeleteNodesAction = this.container.get<any>("DeleteNodesAction");
    const selection = this.container.get<any>("selection");
    const Node = this.container.get<any>("Node");
    const ui = this.container.get<UIFacade>("ui");

    // Ctrl/Cmd shortcuts
    if (event.ctrlKey || event.metaKey) {
      // With Shift, browsers report either "z" or "Z", depending on the platform
      const key = event.key.toLowerCase();

      // Undo: Ctrl/Cmd + Z (without Shift)
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        actionManager.undo();
        return;
      }

      // Redo: Ctrl/Cmd + Shift + Z OR Ctrl/Cmd + Y
      if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        actionManager.redo();
        return;
      }

      // Save: Ctrl/Cmd + S
      if (key === "s") {
        event.preventDefault();
        ui.getElement("saveImageButton")?.click();
        ui.getElement("exportGraphButton")?.click();
        return;
      }

      return; // Don't process other Ctrl/Cmd shortcuts
    }

    // Shift key shortcuts (without Ctrl/Cmd/Alt)
    if (event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
      this.preventTypeToSelect(event);
      switch (event.key) {
        case "A":
          modeFactory.setCurrentMode("arrow");
          this.updateModeUI("arrow");
          break;
      }
      return; // Don't process other Shift shortcuts
    }

    // Plain key shortcuts (without modifiers)
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      this.preventTypeToSelect(event);
      switch (event.key) {
        // Selection shortcuts
        case "a":
          actionManager.addAction(new SelectAllNodesAction());
          break;
        case "c":
        case "Escape":
          actionManager.addAction(new ClearSelectionAction());
          break;
        case "i":
          actionManager.addAction(new InvertSelectionAction());
          break;
        case "Backspace":
        case "Delete":
          if (!selection.empty) {
            actionManager.addAction(
              new DeleteNodesAction(selection.getItemsOfClass(Node))
            );
          }
          break;

        // Mode shortcuts
        case "v":
          modeFactory.setCurrentMode("vertex");
          this.updateModeUI("vertex");
          break;
        case "e":
          modeFactory.setCurrentMode("edge");
          this.updateModeUI("edge");
          break;
        case "s":
          modeFactory.setCurrentMode("select");
          this.updateModeUI("select");
          break;
        case "d":
          modeFactory.setCurrentMode("delete_vertex");
          this.updateModeUI("delete_vertex");
          break;
        case "l":
          modeFactory.setCurrentMode("delete_edge");
          this.updateModeUI("delete_edge");
          break;
        case "w":
          modeFactory.setCurrentMode("delete_arrow");
          this.updateModeUI("delete_arrow");
          break;
        case "h":
          modeFactory.setCurrentMode("select_chains");
          this.updateModeUI("select_chains");
          break;
        case "r":
          modeFactory.setCurrentMode("random_walk");
          this.updateModeUI("random_walk");
          break;

        // Stop-motion frame capture shortcut
        case "f":
          (ui.getElement("captureFrameBtn") as HTMLButtonElement).click();
          break;
      }
    }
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
      : ["backspace", "delete", "e"].includes(key);
  }

  /**
   * Prevent letters from also choosing an option of a focused dropdown: the mode switch
   * keeps the focus after use, and would replace the mode set by a shortcut.
   */
  private preventTypeToSelect(event: KeyboardEvent): void {
    if (event.target instanceof HTMLSelectElement && /^[a-z]$/i.test(event.key)) {
      event.preventDefault();
    }
  }

  /**
   * Update the mode UI element to reflect the current mode
   */
  private updateModeUI(mode: string): void {
    const modeSwitch = document.getElementById(
      "modeSwitch"
    ) as HTMLSelectElement;
    if (modeSwitch) {
      modeSwitch.value = mode;
    }
  }

  /**
   * Detach keyboard event listeners
   */
  detachEventListeners(): void {
    document.removeEventListener("keydown", this.handleKeyDown.bind(this));
  }
}
