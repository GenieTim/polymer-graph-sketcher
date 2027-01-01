import { Graph } from "../models/Graph";
import { assignDefaultStyle, createDefaultStyle, parseStyleValue } from "../utils/DefaultStyle";
import { GlobalSettings, parseMovieResolution } from "../utils/GlobalSettings";

/**
 * Serialized animation data for stop-motion recordings
 */
export interface SerializedStopMotionFrame {
  graphState: {
    nodes: Array<{ id: number; x: number; y: number; radius: number; strokeWidth: number; fillColor: string; strokeColor: string }>;
    edges: Array<{ fromId: number; toId: number; color: string; weight: number }>;
    arrows: Array<{ fromId: number; toId: number; color: string; width: number; headAtStart: boolean; headAtEnd: boolean }>;
    zigzagSpacing?: number;
    zigzagLength?: number;
    zigzagEndLengths?: number;
  };
  duration: number;
  timestamp: number;
}

/**
 * Serialized edge recording data
 */
export interface SerializedRecordedEdge {
  type: "add" | "remove";
  fromNodeId: number;
  toNodeId: number;
  color: string;
  weight: number;
}

/**
 * Serialized animation data container
 */
export interface SerializedAnimations {
  stopMotion?: {
    frames: SerializedStopMotionFrame[];
    frameDuration: number;
    isRecording: boolean;
  };
  recordedEdges?: {
    edges: SerializedRecordedEdge[];
    isRecording: boolean;
  };
}

/**
 * Serialized state interface for type safety
 */
export interface SerializedState {
  version?: string;
  timestamp?: string;
  graph: any;
  settings: any;
  animations?: SerializedAnimations;
}

/** The settings for snapping, which belong to the browser. See `SnappingService`. */
type BrowserSetting = "snapToGrid" | "gridSize" | "snapToVertices";

/**
 * The settings that belong to a drawing, as opposed to those of the browser and the runtime
 * state of an export
 */
export type DocumentSettings = Omit<
  GlobalSettings,
  "isScaled" | "exportScaleFactor" | BrowserSetting
>;

/**
 * Service for persisting and loading application state to/from localStorage
 * Also provides centralized serialization for export/import functionality
 * Follows the singleton pattern consistent with the codebase architecture
 */
export class StorageService {
  private static readonly STORAGE_KEY = "polymer-graph-sketcher-state";
  private static readonly STORAGE_VERSION = "1.0";

  /**
   * Serialize the current graph and settings to a JSON-compatible object
   * This is the centralized method used by both localStorage and file export
   * @param graph The graph instance to serialize
   * @param settings The settings instance to serialize
   * @param animations Optional animation data to include
   * @returns Serialized state object
   */
  static serialize(graph: Graph, settings: GlobalSettings, animations?: SerializedAnimations | null): SerializedState {
    const { snapToGrid, gridSize, snapToVertices, ...savedSettings } = settings;
    const state: SerializedState = {
      version: this.STORAGE_VERSION,
      timestamp: new Date().toISOString(),
      graph: graph,  // Graph already has proper toJSON via its structure
      settings: {
        ...savedSettings,
        // Never persist the temporary scaling of an export that is currently running
        isScaled: false,
        exportScaleFactor: 1,
        canvasSize: {
          x: Math.round(settings.canvasSize.x / settings.exportScaleFactor),
          y: Math.round(settings.canvasSize.y / settings.exportScaleFactor),
        },
      },
    };

    // Only include animations if they exist
    if (animations && Object.keys(animations).length > 0) {
      state.animations = animations;
    }

    return state;
  }

  /**
   * Deserialize state and populate graph and settings instances
   * This is the centralized method used by both localStorage and file import
   * @param data The serialized state data
   * @param graph The graph instance to populate
   * @param settings The settings instance to populate
   * @returns Object with success flag and optional animation data
   */
  static deserialize(
    data: SerializedState,
    graph: Graph,
    settings: GlobalSettings
  ): { success: boolean; animations?: SerializedAnimations } {
    try {
      // Version compatibility check
      if (data.version && data.version !== this.STORAGE_VERSION) {
        console.warn(
          `State version mismatch. Expected ${this.STORAGE_VERSION}, got ${data.version}`
        );
        // Could add migration logic here in the future
      }

      const { graphData, settingsData } = this.splitState(data);
      if (graphData) {
        this.parseGraph(graphData); // throws if invalid, before changing anything
        graph.fromJSON(graphData);
      }
      if (settingsData) {
        this.applySettings(settingsData, settings);
      }

      // Return animation data if present (to be restored by caller)
      return {
        success: true,
        animations: data.animations,
      };
    } catch (error) {
      console.error("Failed to deserialize state:", error);
      return { success: false };
    }
  }

  /**
   * Handle both the current format (with settings) and the legacy one (graph only)
   */
  private static splitState(data: SerializedState): { graphData: any; settingsData: any } {
    return "settings" in data
      ? { graphData: data.graph, settingsData: data.settings }
      : { graphData: data, settingsData: null };
  }

  /**
   * Create a new graph from serialized data
   * @throws Error if the data is invalid
   */
  private static parseGraph(data: any): Graph {
    const graph = new Graph();
    graph.fromJSON(data);
    graph.getAllNodes().forEach(({ id, coordinates }) => {
      if (!coordinates || !("x" in coordinates) || !("y" in coordinates)) {
        throw new Error(`Node ${id} has no coordinates`);
      }
    });
    return graph;
  }

  /**
   * Read a serialized state without changing the current one
   * @param data The serialized state data
   * @param currentSettings Used for settings that the data does not contain
   * @throws Error if the data is invalid
   */
  static parse(
    data: SerializedState,
    currentSettings: GlobalSettings
  ): { graph: Graph; settings: DocumentSettings; animations?: SerializedAnimations } {
    const { graphData, settingsData } = this.splitState(data);
    const graph = this.parseGraph(graphData);
    const settings = this.captureSettings(currentSettings);
    if (settingsData) {
      this.applySettings(settingsData, settings);
    }
    return { graph, settings, animations: this.parseAnimations(data.animations, graph) };
  }

  /**
   * Get the usable parts of serialized animations: they are not worth failing for
   */
  private static parseAnimations(data: any, graph: Graph): SerializedAnimations | undefined {
    const result: SerializedAnimations = {};
    const frames = data?.stopMotion?.frames;
    if (
      Array.isArray(frames) &&
      frames.every(
        (frame) =>
          Array.isArray(frame?.graphState?.nodes) && Array.isArray(frame.graphState.edges)
      )
    ) {
      result.stopMotion = data.stopMotion;
    }
    const recordedEdges = data?.recordedEdges?.edges;
    if (
      Array.isArray(recordedEdges) &&
      recordedEdges.every(
        (edge) => graph.hasNode(edge?.fromNodeId) && graph.hasNode(edge?.toNodeId)
      )
    ) {
      result.recordedEdges = data.recordedEdges;
    }
    if (Object.keys(result).length < Object.keys(data ?? {}).length) {
      console.warn("Ignoring invalid animation data");
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }

  /**
   * Get a copy of the settings that belong to a drawing
   */
  static captureSettings(settings: GlobalSettings): DocumentSettings {
    const {
      isScaled,
      exportScaleFactor,
      snapToGrid,
      gridSize,
      snapToVertices,
      ...documentSettings
    } = settings;
    return {
      ...documentSettings,
      canvasSize: { ...settings.canvasSize },
      defaultStyle: assignDefaultStyle(createDefaultStyle(), settings.defaultStyle),
    };
  }

  /**
   * Go back to settings from `captureSettings()`
   */
  static restoreSettings(captured: DocumentSettings, settings: GlobalSettings): void {
    Object.assign(settings, captured, {
      canvasSize: { ...captured.canvasSize },
      defaultStyle: assignDefaultStyle(settings.defaultStyle, captured.defaultStyle),
    });
  }

  /**
   * Apply settings from serialized data to a GlobalSettings instance
   * @param data The serialized settings data
   * @param settings The settings instance to populate
   */
  private static applySettings(data: any, settings: DocumentSettings): void {
    if (data.canvasSize?.x >= 1 && data.canvasSize?.y >= 1) {
      settings.canvasSize.x = data.canvasSize.x;
      settings.canvasSize.y = data.canvasSize.y;
    }
    settings.backgroundColor =
      parseStyleValue(data.backgroundColor, settings.backgroundColor) ?? settings.backgroundColor;
    settings.borderColor =
      parseStyleValue(data.borderColor, settings.borderColor) ?? settings.borderColor;
    assignDefaultStyle(settings.defaultStyle, data.defaultStyle);
    if (data.interpolationMode !== undefined) {
      settings.interpolationMode = data.interpolationMode;
    }
    settings.movieResolution = parseMovieResolution(data.movieResolution);
    if (data.disablePBC !== undefined) {
      settings.disablePBC = data.disablePBC;
    }
    // Note: isScaled is deliberately not persisted as it's a runtime state
  }

  /**
   * Save the current graph and settings to localStorage
   * @param graph The graph instance to save
   * @param settings The settings instance to save
   * @param animations Optional animation data to save
   * @returns whether it was saved, which fails e.g. if the storage is full or disabled
   */
  static saveState(graph: Graph, settings: GlobalSettings, animations?: SerializedAnimations | null): boolean {
    try {
      const state = this.serialize(graph, settings, animations);
      localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error("Failed to save state to localStorage:", error);
      // Don't throw - localStorage failures shouldn't break the app
      return false;
    }
  }

  /**
   * Load the graph and settings from localStorage
   * @param graph The graph instance to populate
   * @param settings The settings instance to populate
   * @returns Object with success flag and optional animation data
   */
  static loadState(graph: Graph, settings: GlobalSettings): { success: boolean; animations?: SerializedAnimations } {
    try {
      const stateJson = localStorage.getItem(this.STORAGE_KEY);
      if (!stateJson) {
        console.log("No saved state found in localStorage");
        return { success: false };
      }

      const state = JSON.parse(stateJson);
      const result = this.deserialize(state, graph, settings);
      
      if (result.success) {
        console.log(`State loaded from localStorage (saved at ${state.timestamp || "unknown time"})`);
      }
      
      return result;
    } catch (error) {
      console.error("Failed to load state from localStorage:", error);
      return { success: false };
    }
  }

  /**
   * Clear all saved state from localStorage
   */
  static clearState(): void {
    try {
      localStorage.removeItem(this.STORAGE_KEY);
      console.log("State cleared from localStorage");
    } catch (error) {
      console.error("Failed to clear state from localStorage:", error);
    }
  }

  /**
   * Check if there is saved state available
   */
  static hasSavedState(): boolean {
    try {
      return localStorage.getItem(this.STORAGE_KEY) !== null;
    } catch (error) {
      console.error("Failed to check for saved state:", error);
      return false;
    }
  }
}
