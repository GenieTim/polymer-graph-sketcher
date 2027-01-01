import { Observable } from "./Observable";

/** The menus of the menu bar, in the order in which they are shown */
export const MENUS = ["File", "Edit", "Select", "Generate", "Tools", "View", "Help"] as const;
export type MenuName = (typeof MENUS)[number];

/**
 * Something the user can do, from a menu, a button or the keyboard
 */
export interface Command {
  /** Unique identifier, e.g. `edit.undo` */
  id: string;
  /** Text shown in the menu */
  label: string;
  menu: MenuName;
  /** Commands of the same group are shown together, separated from other groups by a divider */
  group?: string;
  /**
   * Keyboard shortcuts, e.g. `Mod+Shift+Z` or `V`; `Mod` is Cmd on macOS and Ctrl elsewhere.
   * The first one is shown in the menu. A plain letter means without Shift.
   */
  shortcuts?: string[];
  run: () => void;
  /** Whether the command can currently be used; always, if omitted */
  isEnabled?: () => boolean;
  /** For commands that switch something on and off: whether it is currently on */
  isChecked?: () => boolean;
  /** Whether the command is only available with its shortcuts, and not listed in menus */
  hidden?: boolean;
}

/**
 * All commands of the application: the single source for menus, buttons and shortcuts
 */
export class CommandRegistry {
  private commands = new Map<string, Command>();
  /** Notifies when the enabled or checked state of commands may have changed */
  readonly changes = new Observable<void>();

  register(...commands: Command[]): void {
    commands.forEach((command) => {
      if (this.commands.has(command.id)) {
        throw new Error(`Command '${command.id}' is already registered`);
      }
      this.commands.set(command.id, command);
    });
    this.changes.notify();
  }

  get(id: string): Command | null {
    return this.commands.get(id) ?? null;
  }

  /** All commands, in the order of their registration */
  getAll(): Command[] {
    return [...this.commands.values()];
  }

  /** The commands to show in a menu, i.e., without hidden ones */
  getByMenu(menu: MenuName): Command[] {
    return this.getAll().filter((command) => command.menu === menu && !command.hidden);
  }

  isEnabled(id: string): boolean {
    const command = this.commands.get(id);
    return command !== undefined && (command.isEnabled?.() ?? true);
  }

  /**
   * Run a command, unless it is unknown or disabled
   * @returns whether it ran
   */
  execute(id: string): boolean {
    if (!this.isEnabled(id)) {
      return false;
    }
    this.commands.get(id)!.run();
    this.changes.notify();
    return true;
  }
}
