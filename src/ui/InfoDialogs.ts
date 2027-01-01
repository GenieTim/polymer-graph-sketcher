import type { Container } from "../core/Container";
import { MENUS, type CommandRegistry } from "../core/CommandRegistry";
import { toBibTeX, toText } from "../utils/citation";
import { createElement, getRequiredElement } from "./dom";
import { closeDialog, openDialog } from "./layers";
import { formatShortcut } from "./shortcuts";
import { fillExamplesDialog } from "./StartScreen";
import { showToast } from "./toast";

/**
 * The dialogs that only show something: examples, keyboard shortcuts and how to cite
 */
export class InfoDialogs {
  constructor(private container: Container) {}

  attachEventListeners(): void {
    this.attachCopyButton("copyCitationTextButton", "citationText");
    this.attachCopyButton("copyBibTeXButton", "citationBibTeX");
  }

  openExamples(): void {
    const dialog = getRequiredElement("examplesDialog");
    fillExamplesDialog(this.container, () => closeDialog(dialog));
    openDialog(dialog);
  }

  openCitation(): void {
    getRequiredElement("citationText").textContent = toText();
    getRequiredElement("citationBibTeX").textContent = toBibTeX();
    openDialog(getRequiredElement("citeDialog"));
  }

  openShortcuts(): void {
    const commands = this.container.get<CommandRegistry>("commands");
    const sections = MENUS.map((menu) => {
      const rows = commands
        .getAll() // also those that are not in the menu
        .filter((command) => command.menu === menu && command.shortcuts?.length)
        .map(({ label, shortcuts }) =>
          createElement(
            "div",
            { class: "shortcut" },
            createElement("dt", {}, label.replace(/…$/, "")),
            createElement(
              "dd",
              {},
              ...shortcuts!.map((shortcut) => createElement("kbd", {}, formatShortcut(shortcut)))
            )
          )
        );
      return rows.length > 0
        ? [createElement("section", {}, createElement("h3", {}, menu), createElement("dl", {}, ...rows))]
        : [];
    });
    getRequiredElement("shortcutList").replaceChildren(...sections.flat());
    openDialog(getRequiredElement("shortcutsDialog"));
  }

  private attachCopyButton(buttonId: string, sourceId: string): void {
    getRequiredElement(buttonId).addEventListener("click", async () => {
      const source = getRequiredElement(sourceId);
      try {
        await navigator.clipboard.writeText(source.textContent ?? "");
        showToast("Citation copied");
      } catch {
        // Not available or not allowed: let the user copy it
        window.getSelection()?.selectAllChildren(source);
        showToast("The browser did not allow copying. The text is selected: copy it yourself.", "error");
      }
    });
  }
}
