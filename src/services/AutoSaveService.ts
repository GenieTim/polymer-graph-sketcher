import type { ActionManager } from "../actions";
import type { Container } from "../core/Container";
import { ObservableValue } from "../core/Observable";
import type { MovieFacade } from "../facades/MovieFacade";
import type { Graph } from "../models";
import type { GlobalSettings } from "../utils/GlobalSettings";
import { StorageService } from "./StorageService";

export type SaveStatus = "none" | "saving" | "saved" | "failed";

/** How long to wait for further changes before saving, in ms */
const DELAY = 1000;

/**
 * Service that saves the drawing in the browser shortly after every change
 */
export class AutoSaveService {
  readonly status = new ObservableValue<SaveStatus>("none");
  /** Only save if there is something new, to not overwrite what another tab saved meanwhile */
  private hasChanges = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private container: Container) {}

  /**
   * Save from now on
   * @param isSaved - Whether the current drawing comes from the browser
   */
  start(isSaved: boolean): void {
    this.status.value = isSaved ? "saved" : "none";
    this.container.get<ActionManager>("actionManager").changes.subscribe(() => this.schedule());
    this.container.get<MovieFacade>("movie").changes.subscribe(() => this.schedule());
    window.addEventListener("beforeunload", () => {
      if (this.hasChanges) this.save();
    });
  }

  /**
   * Save soon, once there are no more changes
   */
  schedule(): void {
    this.hasChanges = true;
    this.status.value = "saving";
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      if (this.container.get<GlobalSettings>("settings").isScaled) {
        this.schedule(); // an export is running
      } else {
        this.save();
      }
    }, DELAY);
  }

  /**
   * Remove what is saved. The current drawing is saved again only after it is changed.
   */
  clear(): void {
    clearTimeout(this.timer);
    StorageService.clearState();
    this.hasChanges = false;
    this.status.value = "none";
  }

  private save(): void {
    clearTimeout(this.timer);
    const success = StorageService.saveState(
      this.container.get<Graph>("graph"),
      this.container.get<GlobalSettings>("settings"),
      this.container.get<MovieFacade>("movie").getSerializableAnimationData()
    );
    this.hasChanges = !success;
    this.status.value = success ? "saved" : "failed";
  }
}
