import type { Container } from "../core/Container";
import type { CommandRegistry } from "../core/CommandRegistry";
import { createIcon, type IconName } from "./icons";
import { formatShortcut } from "./shortcuts";

/**
 * Connects all elements with a `data-command` attribute to that command: clicking runs it, and
 * they show whether it is available and, if it can be switched on and off, whether it is on.
 *
 * With a `data-icon`, the button gets that icon, labelled by the command.
 */
export class CommandButtons {
  private buttons: HTMLButtonElement[] = [];
  private commands: CommandRegistry;

  constructor(container: Container) {
    this.commands = container.get<CommandRegistry>("commands");
  }

  attachEventListeners(): void {
    this.buttons = [...document.querySelectorAll<HTMLButtonElement>("button[data-command]")];
    this.buttons.forEach((button) => {
      const { command, icon } = button.dataset;
      if (icon) {
        button.prepend(createIcon(icon as IconName));
      }
      button.addEventListener("click", () => this.commands.execute(command!));
    });
    this.commands.changes.subscribe(() => this.update());
    this.update();
  }

  private update(): void {
    this.buttons.forEach((button) => {
      const id = button.dataset.command!;
      const command = this.commands.get(id);
      button.hidden = command === null;
      if (!command) return;

      if (!button.title) {
        const shortcut = command.shortcuts?.[0];
        button.title = command.label + (shortcut ? ` (${formatShortcut(shortcut)})` : "");
        if (button.dataset.icon) {
          button.setAttribute("aria-label", command.label);
        }
      }
      button.disabled = !this.commands.isEnabled(id);
      if (button.disabled && button === document.activeElement) {
        button.blur(); // browsers swallow key presses while a disabled button has the focus
      }
      if (command.isChecked) {
        button.setAttribute("aria-pressed", String(command.isChecked()));
      }
    });
  }
}
