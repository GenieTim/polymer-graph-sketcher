import { InteractionMode } from "./InteractionMode";
import { VertexMode } from "./VertexMode";
import { EdgeMode } from "./EdgeMode";
import { ArrowMode } from "./ArrowMode";
import { SelectMode } from "./SelectMode";
import { EraserMode } from "./EraserMode";
import { RandomWalkMode } from "./RandomWalkMode";
import { Point } from "../models";
import { Container } from "../core/Container";
import { Observable } from "../core/Observable";

/**
 * Factory for creating and managing interaction modes
 * Implements the Factory pattern
 */
export class InteractionModeFactory {
  private modes = new Map<string, InteractionMode>();
  private currentMode: InteractionMode | null = null;
  /** Notifies with the name of the new mode whenever it was set */
  readonly changes = new Observable<string>();

  constructor(
    nodeCounter: { value: number },
    graph: any,
    selection: any,
    doRandomWalk: (startPoint: Point) => any,
    container: Container
  ) {
    // Register all available modes
    this.modes.set("vertex", new VertexMode(nodeCounter, graph, container));
    this.modes.set("edge", new EdgeMode(graph, selection, container));
    this.modes.set("arrow", new ArrowMode(graph, selection, container));
    this.modes.set("select", new SelectMode(graph, selection, container));
    this.modes.set("eraser", new EraserMode(graph, container));
    this.modes.set("random_walk", new RandomWalkMode(nodeCounter, doRandomWalk));

    // Initial mode
    this.setCurrentMode("vertex");
  }

  /**
   * Whether the mode with this name is the active one
   */
  isCurrent(name: string): boolean {
    return this.currentMode !== null && this.currentMode === this.modes.get(name);
  }

  /**
   * Set the current active mode
   */
  setCurrentMode(name: string): boolean {
    const mode = this.modes.get(name);
    
    if (!mode) {
      console.warn(`Mode '${name}' not found`);
      return false;
    }

    // Call onExit on the previous mode
    if (this.currentMode && this.currentMode.onExit) {
      this.currentMode.onExit();
    }

    this.currentMode = mode;

    // Call onEnter on the new mode
    if (this.currentMode.onEnter) {
      this.currentMode.onEnter();
    }

    this.changes.notify(name);
    return true;
  }

  /**
   * Get the current active mode
   */
  getCurrentMode(): InteractionMode | null {
    return this.currentMode;
  }
}
