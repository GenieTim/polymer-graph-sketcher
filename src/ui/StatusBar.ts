import type { Container } from "../core/Container";
import type { Observable } from "../core/Observable";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import type { AutoSaveService, SaveStatus } from "../services/AutoSaveService";
import { getRequiredElement } from "./dom";
import { TOOLS } from "./tools";

const SAVE_STATUS: Record<SaveStatus, { text: string; title: string }> = {
  none: { text: "", title: "" },
  saving: { text: "Saving…", title: "Your drawing is being saved in this browser" },
  saved: { text: "Saved", title: "Your drawing is saved in this browser. Use File > Save for a file." },
  failed: {
    text: "Not saved",
    title: "Your drawing could not be saved in this browser. Use File > Save to keep it.",
  },
};

/**
 * The bar at the bottom: what the current tool does, the zoom level, and whether the drawing is saved.
 * The `UIFacade` updates the numbers of vertices and edges.
 */
export class StatusBar {
  constructor(private container: Container) {}

  attachEventListeners(): void {
    const modeFactory = this.container.get<InteractionModeFactory>("modeFactory");
    const showHint = () => {
      const tool = TOOLS.find(({ mode }) => modeFactory.isCurrent(mode));
      getRequiredElement("status-hint").textContent = tool?.hint ?? "";
    };
    modeFactory.changes.subscribe(showHint);
    showHint();

    if (this.container.has("viewport")) {
      const viewport = this.container.get<{ zoom: number; changes: Observable<number> }>("viewport");
      const showZoom = () => {
        getRequiredElement("zoom-level").textContent = `${Math.round(viewport.zoom * 100)} %`;
      };
      viewport.changes.subscribe(showZoom);
      showZoom();
    }

    const { status } = this.container.get<AutoSaveService>("autoSave");
    const showStatus = (value: SaveStatus) => {
      const element = getRequiredElement("save-status");
      element.textContent = SAVE_STATUS[value].text;
      element.title = SAVE_STATUS[value].title;
      element.classList.toggle("text-danger", value === "failed");
    };
    status.subscribe(showStatus);
    showStatus(status.value);
  }
}
