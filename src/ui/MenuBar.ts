import type { Container } from "../core/Container";
import { MENUS, type Command, type CommandRegistry } from "../core/CommandRegistry";
import { createElement, getRequiredElement } from "./dom";
import { getOpenMenuToggle, hideMenu, showMenu } from "./layers";
import { formatShortcut } from "./shortcuts";

/** What the export button offers; "Save" needs more context there */
const EXPORT_ITEMS = [
  { id: "file.exportImage" },
  { id: "file.copyPng" },
  { id: "file.copySvg" },
  { id: "file.save", label: "Save as JSON" },
];

/**
 * The menus, generated from the commands
 */
export class MenuBar {
  private commands: CommandRegistry;
  private items: { element: HTMLButtonElement; command: Command }[] = [];
  private toggles: HTMLButtonElement[] = [];

  constructor(container: Container) {
    this.commands = container.get<CommandRegistry>("commands");
  }

  /**
   * Create the menus. All commands must be registered before.
   */
  attachEventListeners(): void {
    const menuBar = getRequiredElement("menu-bar");
    menuBar.append(...MENUS.map((menu) => this.createMenu(menu)));

    const exportMenu = getRequiredElement("export-menu");
    EXPORT_ITEMS.forEach(({ id, label }) => {
      const command = this.commands.get(id);
      if (command) {
        exportMenu.append(this.createItem(command, getRequiredElement("exportMenuButton"), label));
      }
    });

    this.commands.changes.subscribe(() => this.update());
    this.update();
  }

  private createMenu(menu: (typeof MENUS)[number]): HTMLElement {
    const toggle = createElement(
      "button",
      {
        type: "button",
        class: "menu-toggle",
        "data-bs-toggle": "dropdown",
        "data-bs-offset": "0,2",
        "aria-expanded": "false",
        "aria-haspopup": "menu",
      },
      menu
    );
    const list = createElement("div", { class: "dropdown-menu", role: "menu", "aria-label": menu });
    this.getGroups(menu).forEach((group, i) => {
      if (i > 0) {
        list.append(createElement("hr", { class: "dropdown-divider" }));
      }
      list.append(...group.map((command) => this.createItem(command, toggle)));
    });
    toggle.disabled = list.childElementCount === 0;

    this.toggles.push(toggle);
    toggle.addEventListener("mouseenter", () => {
      const open = getOpenMenuToggle();
      if (open && this.toggles.includes(open as HTMLButtonElement)) {
        this.switchMenu(open, toggle);
      }
    });
    const element = createElement("div", { class: "dropdown" }, toggle, list);
    element.addEventListener("keydown", (event) => this.handleArrowKeys(event, toggle));
    return element;
  }

  /** Commands by group, in the order in which the groups were first used */
  private getGroups(menu: (typeof MENUS)[number]): Command[][] {
    const groups = new Map<string | undefined, Command[]>();
    this.commands.getByMenu(menu).forEach((command) => {
      groups.set(command.group, [...(groups.get(command.group) ?? []), command]);
    });
    return [...groups.values()];
  }

  private createItem(command: Command, toggle: HTMLElement, label = command.label): HTMLElement {
    const shortcut = command.shortcuts?.[0];
    const element = createElement(
      "button",
      {
        type: "button",
        class: "dropdown-item",
        role: command.isChecked ? "menuitemcheckbox" : "menuitem",
      },
      createElement("span", { class: "menu-label" }, label),
      ...(shortcut ? [createElement("kbd", {}, formatShortcut(shortcut))] : [])
    );
    element.addEventListener("click", (event) => {
      this.commands.execute(command.id);
      // Used with the keyboard, unless the command moved the focus
      if (event.detail === 0 && document.activeElement === element) {
        toggle.focus();
      }
    });
    this.items.push({ element, command });
    return element;
  }

  private update(): void {
    this.items.forEach(({ element, command }) => {
      element.disabled = !this.commands.isEnabled(command.id);
      if (command.isChecked) {
        element.setAttribute("aria-checked", String(command.isChecked()));
      }
    });
  }

  /** Bootstrap handles the other keys */
  private handleArrowKeys(event: KeyboardEvent, toggle: HTMLButtonElement): void {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const toggles = this.toggles.filter(({ disabled }) => !disabled);
    const next = toggles[(toggles.indexOf(toggle) + step + toggles.length) % toggles.length];
    if (getOpenMenuToggle()) {
      this.switchMenu(toggle, next);
    } else {
      next.focus();
    }
  }

  private switchMenu(from: HTMLElement, to: HTMLElement): void {
    if (from !== to) {
      hideMenu(from);
      showMenu(to);
      to.focus();
    }
  }
}
