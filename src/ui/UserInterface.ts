import type { Container } from "../core/Container";
import { createElement, getRequiredElement } from "./dom";
import { CommandButtons } from "./CommandButtons";
import { ExportDialog } from "./ExportDialog";
import { InfoDialogs } from "./InfoDialogs";
import { MenuBar } from "./MenuBar";
import { MoviePanel } from "./MoviePanel";
import { SidePanel } from "./SidePanel";
import { StartScreen } from "./StartScreen";
import { StatusBar } from "./StatusBar";
import { TOOLS } from "./tools";

/**
 * Everything around the canvas. The commands of `registerAppCommands()` use its parts.
 */
export class UserInterface {
  readonly sidePanel: SidePanel;
  readonly moviePanel: MoviePanel;
  readonly startScreen: StartScreen;
  readonly exportDialog: ExportDialog;
  readonly infoDialogs: InfoDialogs;

  constructor(private container: Container) {
    this.sidePanel = new SidePanel(container);
    this.moviePanel = new MoviePanel(container);
    this.startScreen = new StartScreen(container);
    this.exportDialog = new ExportDialog(container);
    this.infoDialogs = new InfoDialogs(container);
  }

  /**
   * Create the menus and tools, and attach all event listeners. To be called once all commands
   * are registered and the drawing is loaded.
   */
  attachEventListeners(): void {
    getRequiredElement("tool-bar").append(
      ...TOOLS.map(({ mode }) =>
        createElement("button", {
          type: "button",
          class: "icon-button",
          "data-command": `tool.${mode}`,
          "data-icon": mode,
        })
      )
    );
    [
      new MenuBar(this.container),
      new CommandButtons(this.container),
      new StatusBar(this.container),
      this.sidePanel,
      this.moviePanel,
      this.startScreen,
      this.exportDialog,
      this.infoDialogs,
    ].forEach((part) => part.attachEventListeners());
  }
}
