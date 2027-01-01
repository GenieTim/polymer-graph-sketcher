import { Container } from "../core/Container";
import { Graph } from "../models";
import type { GraphSnapshot } from "../models/Graph";
import {
  StorageService,
  type DocumentSettings,
  type SerializedAnimations,
  type SerializedState,
} from "./StorageService";
import { GlobalSettings } from "../utils";
import { downloadBlob } from "../utils/dom";
import type { UIFacade } from "../facades/UIFacade";
import type { CanvasFacade } from "../facades/CanvasFacade";
import type { MovieFacade } from "../facades/MovieFacade";
import { SwapStateAction, type ActionManager } from "../actions";
import type { Selectable, SelectionService } from "./SelectionService";

/**
 * Everything that is replaced when loading another drawing
 */
interface DocumentState {
  graph: GraphSnapshot;
  settings: DocumentSettings;
  selection: Selectable[];
  animations?: SerializedAnimations;
}

/**
 * Service for file I/O operations
 * Handles import/export of graphs. See `ExportService` for images.
 */
export class FileService {
  private container: Container;

  constructor(container: Container) {
    this.container = container;
  }

  /**
   * Export the graph to a JSON file
   */
  exportGraph(): void {
    const graph = this.container.get<Graph>("graph");
    const settings = this.container.get<GlobalSettings>("settings");
    
    // Get animation data from MovieFacade if available
    let animations = null;
    try {
      const movieFacade = this.container.get<MovieFacade>("movie");
      if (movieFacade) {
        animations = movieFacade.getSerializableAnimationData();
      }
    } catch (error) {
      // MovieFacade might not be registered yet, that's okay
      console.log("MovieFacade not available for animation export");
    }

    const state = StorageService.serialize(graph, settings, animations);
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: "application/json",
    });
    downloadBlob(blob, "graph.json");
  }

  /**
   * Import a graph from a JSON file, after asking if this replaces a drawing
   */
  async importGraph(file: File): Promise<void> {
    try {
      this.loadState(JSON.parse(await file.text()), { confirm: true });
    } catch (error) {
      console.error("Error importing graph:", error);
      alert(
        "Failed to import graph. The file may be corrupted or in an incompatible format. " +
          "Your current drawing has not been changed."
      );
    }
  }

  /**
   * Replace the current drawing, in an undoable way
   *
   * @param data - The state to load, in the format of `exportGraph()`
   * @param options.confirm - Whether to ask the user first, unless there is nothing to replace
   * @returns false if the user declined
   * @throws Error if the data is invalid. The current drawing is unchanged in that case.
   */
  loadState(data: unknown, options: { confirm?: boolean } = {}): boolean {
    const graph = this.container.get<Graph>("graph");
    const settings = this.container.get<GlobalSettings>("settings");
    if (settings.isScaled) {
      throw new Error("Cannot load a drawing while exporting");
    }

    const parsed = StorageService.parse(data as SerializedState, settings);

    const nodeCount = graph.getNrOfNodes();
    const frameCount = parsed.animations?.stopMotion
      ? this.container.get<MovieFacade>("movie").getStopMotionFrameCount()
      : 0;
    if (options.confirm && (nodeCount > 0 || frameCount > 0)) {
      const replaced = [
        `your current drawing (${nodeCount} vertices, ${graph.getNrOfEdges()} edges)`,
        ...(frameCount > 0 ? [`the ${frameCount} captured movie frames`] : []),
      ].join(" and ");
      if (!confirm(`This replaces ${replaced}. You can go back with Undo. Continue?`)) {
        return false;
      }
    }

    const replacesAnimations = parsed.animations !== undefined;
    this.container.get<ActionManager>("actionManager").addAction(
      new SwapStateAction<DocumentState>(
        {
          graph: parsed.graph.createSnapshot(),
          settings: parsed.settings,
          selection: [],
          animations: parsed.animations,
        },
        () => this.captureDocument(replacesAnimations),
        (state) => this.restoreDocument(state)
      )
    );
    return true;
  }

  /**
   * Capture the current drawing
   * @param withAnimations - Whether to include the movie frames. They are only replaced, and
   *                         thus only need to be restored, if the loaded state has some, too.
   */
  private captureDocument(withAnimations: boolean): DocumentState {
    const movie = this.container.get<MovieFacade>("movie");
    return {
      graph: this.container.get<Graph>("graph").createSnapshot(),
      settings: StorageService.captureSettings(this.container.get<GlobalSettings>("settings")),
      selection: this.container.get<SelectionService>("selection").getSelectedItems(),
      animations: withAnimations
        ? {
            stopMotion: {
              frames: [],
              frameDuration: movie.getStopMotionFrameDuration(),
              isRecording: movie.isStopMotionRecording(),
            },
            recordedEdges: { edges: [], isRecording: false },
            ...movie.getSerializableAnimationData(),
          }
        : undefined,
    };
  }

  /**
   * Make a captured or loaded drawing the current one
   */
  private restoreDocument(state: DocumentState): void {
    const graph = this.container.get<Graph>("graph");

    graph.restoreSnapshot(state.graph);
    StorageService.restoreSettings(
      state.settings,
      this.container.get<GlobalSettings>("settings")
    );
    this.container.get<SelectionService>("selection").setSelectedItems(state.selection);
    this.adoptDocument(state.animations);
  }

  /**
   * Bring everything else in line after the graph and the settings were replaced
   */
  adoptDocument(animations?: SerializedAnimations): void {
    const graph = this.container.get<Graph>("graph");
    const settings = this.container.get<GlobalSettings>("settings");
    const nodeCounter = this.container.get<{ value: number }>("nodeCounter");

    graph.getAllNodeIds().forEach((id) => {
      nodeCounter.value = Math.max(nodeCounter.value, id + 1);
    });

    this.container
      .get<CanvasFacade>("canvas")
      .resize(settings.canvasSize.x, settings.canvasSize.y);
    this.container.get<UIFacade>("ui").updateSettingsUI(settings);

    if (animations) {
      this.restoreAnimations(animations, graph);
    }
  }

  private restoreAnimations(animations: SerializedAnimations, graph: Graph): void {
    try {
      this.container.get<MovieFacade>("movie").restoreAnimationData(animations, graph);
    } catch (error) {
      // Not worth losing the drawing for
      console.warn("Could not restore animation data:", error);
    }
  }
}
