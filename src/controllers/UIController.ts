import { Container } from "../core/Container";
import {
  GraphMutationAction,
  NodePropertyUpdateAction,
  SelectNodesAction,
  Action,
  ActionManager,
} from "../actions";
import {
  ClearSelectionAction,
  InvertSelectionAction,
  SelectAllNodesAction,
} from "../actions";
import { Graph, Node } from "../models";
import { Colour } from "../utils/Colour";
import { SelectionService, GraphOperationsService, FileService } from "../services";
import { Application } from "../core/Application";
import { GlobalSettings, InterpolationMode } from "../utils";
import { parseMovieResolution } from "../utils/GlobalSettings";
import { CanvasFacade } from "../facades/CanvasFacade";
import type { UIFacade } from "../facades/UIFacade";
import type { MovieFacade } from "../facades/MovieFacade";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";

/**
 * Controller for UI-related events
 * Handles button clicks, input changes, etc.
 */
export class UIController {
  private container: Container;

  constructor(container: Container) {
    this.container = container;
  }

  /**
   * Helper to attach event listener to element by ID
   */
  private attachListener<K extends keyof HTMLElementEventMap>(
    elementId: string,
    event: K,
    handler: (element: HTMLElement, event: HTMLElementEventMap[K]) => void
  ): void {
    const element = document.getElementById(elementId);
    if (element) {
      element.addEventListener(event, (e) =>
        handler(element, e as HTMLElementEventMap[K])
      );
    }
  }

  /**
   * Helper to attach click listener to button by ID
   */
  private attachButtonClick(buttonId: string, handler: () => void): void {
    this.attachListener(buttonId, "click", handler);
  }

  /**
   * Helper to attach change listener to input by ID
   */
  private attachInputChange(
    inputId: string,
    handler: (element: HTMLInputElement) => void
  ): void {
    this.attachListener(inputId, "change", (element) =>
      handler(element as HTMLInputElement)
    );
  }

  /**
   * Attach event listeners to UI elements
   */
  attachEventListeners(): void {
    this.attachModeSwitch();
    this.attachNodePropertyListeners();
    this.attachEdgePropertyListeners();
    this.attachArrowPropertyListeners();
    this.attachCanvasPropertyListeners();
    this.attachMovieSettingListeners();
    this.attachButtonListeners();
  }

  /**
   * Attach mode switch listener
   */
  private attachModeSwitch(): void {
    const modeSwitch = document.getElementById(
      "modeSwitch"
    ) as HTMLSelectElement;
    if (!modeSwitch) return;

    modeSwitch.addEventListener("change", () => {
      const modeFactory =
        this.container.get<InteractionModeFactory>("modeFactory");
      modeFactory.setCurrentMode(modeSwitch.value);
    });
  }

  /**
   * Attach node property change listeners
   */
  private attachNodePropertyListeners(): void {
    const actionManager = this.container.get<ActionManager>("actionManager");
    const selection = this.container.get<SelectionService>("selection");

    // Helper to create node property update handler
    const createPropertyHandler = (
      propertyName: keyof Node,
      parseValue: (value: string) => any
    ) => {
      return (element: HTMLInputElement) => {
        if (selection.empty) return;
        const targetValue = parseValue(element.value);
        actionManager.addAction(
          new NodePropertyUpdateAction(
            selection.getItemsOfClass(Node),
            targetValue,
            propertyName
          )
        );
      };
    };

    // Attach property listeners using helper
    this.attachInputChange(
      "vertexRadius",
      createPropertyHandler("radius", parseFloat)
    );
    this.attachInputChange(
      "vertexStrokeWidth",
      createPropertyHandler("strokeWidth", parseFloat)
    );
    this.attachInputChange(
      "nodeFillColor",
      createPropertyHandler("fillColor", (v) => v)
    );
    this.attachInputChange(
      "nodeColor",
      createPropertyHandler("strokeColor", (v) => v)
    );

    // Select vertices by stroke color
    this.attachInputChange("selectVerticesStroke", (element) => {
      const graph = this.container.get<Graph>("graph");
      actionManager.addAction(
        new SelectNodesAction(
          graph.getAllNodes().filter((node: Node) => {
            return (
              Colour.deltaE00(
                Colour.hex2lab(node.strokeColor),
                Colour.hex2lab(element.value)
              ) < 10
            );
          }),
          true
        )
      );
    });
  }

  /**
   * Set a property of items such as edges or arrows, in an undoable way
   */
  private updateProperty<T extends object, K extends keyof T>(
    items: T[],
    property: K,
    value: T[K]
  ): void {
    if (items.length === 0) return;
    this.container.get<ActionManager>("actionManager").addAction(
      new GraphMutationAction(() => {
        items.forEach((item) => {
          item[property] = value;
        });
      })
    );
  }

  private getSelectedNodeIds(): number[] {
    return this.container
      .get<SelectionService>("selection")
      .getItemsOfClass(Node)
      .map((node: Node) => node.id);
  }

  /**
   * Attach edge property change listeners
   */
  private attachEdgePropertyListeners(): void {
    const graph = this.container.get<Graph>("graph");
    const getEdges = () =>
      graph.getEdgesWithBothEndsInNodes(this.getSelectedNodeIds());

    this.attachInputChange("edgeColor", (element) =>
      this.updateProperty(getEdges(), "color", element.value)
    );
    this.attachInputChange("lineWidth", (element) =>
      this.updateProperty(getEdges(), "weight", parseFloat(element.value))
    );
  }

  /**
   * Attach arrow property change listeners
   */
  private attachArrowPropertyListeners(): void {
    const graph = this.container.get<Graph>("graph");
    const getArrows = () =>
      graph.getArrowsWithBothEndsInNodes(this.getSelectedNodeIds());

    this.attachInputChange("arrowColor", (element) =>
      this.updateProperty(getArrows(), "color", element.value)
    );
    this.attachInputChange("arrowWidth", (element) =>
      this.updateProperty(getArrows(), "width", parseFloat(element.value))
    );
    this.attachInputChange("arrowHeadAtStart", (element) =>
      this.updateProperty(getArrows(), "headAtStart", element.checked)
    );
    this.attachInputChange("arrowHeadAtEnd", (element) =>
      this.updateProperty(getArrows(), "headAtEnd", element.checked)
    );
  }

  /**
   * Attach canvas property change listeners
   */
  private attachCanvasPropertyListeners(): void {
    const actionManager = this.container.get<ActionManager>("actionManager");
    const settings = this.container.get<GlobalSettings>("settings");
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    const app = this.container.get<Application>("app");
    const graph = this.container.get<Graph>("graph");
    const uiFacade = this.container.get<UIFacade>("ui");

    // Helper to create canvas dimension change action
    const createResizeAction = (width: number, height: number): Action => {
      const previous = { x: settings.canvasSize.x, y: settings.canvasSize.y };
      const resizeElements = uiFacade.getInputChecked("resizeElements");
      const graphAction = new GraphMutationAction(() =>
        canvasFacade.resizeWithGraphScaling(width, height, resizeElements, graph)
      );

      const setSize = (size: { x: number; y: number }): void => {
        settings.canvasSize.x = size.x;
        settings.canvasSize.y = size.y;
        canvasFacade.resize(size.x, size.y);
        uiFacade.updateCanvasSizeUI(size.x, size.y);
      };

      return {
        do: () => {
          graphAction.do();
          setSize({ x: width, y: height });
        },
        undo: () => {
          graphAction.undo();
          setSize(previous);
        },
      };
    };

    // Canvas width & height
    const attachDimension = (inputId: string, dimension: "x" | "y") => {
      this.attachInputChange(inputId, (element) => {
        const value = Math.round(parseFloat(element.value));
        const { x, y } = settings.canvasSize;
        if (!(value >= 1)) {
          // Ignore invalid input
          uiFacade.updateCanvasSizeUI(x, y);
          return;
        }
        actionManager.addAction(
          dimension === "x"
            ? createResizeAction(value, y)
            : createResizeAction(x, value)
        );
      });
    };
    attachDimension("canvasWidth", "x");
    attachDimension("canvasHeight", "y");

    // Colors
    this.attachInputChange("backgroundColor", (element) => {
      settings.backgroundColor = element.value;
      app.render();
    });
    this.attachInputChange("borderColor", (element) => {
      settings.borderColor = element.value;
      app.render();
    });

    // Disable PBC
    this.attachInputChange("disablePBC", (element) => {
      settings.disablePBC = (element as HTMLInputElement).checked;
      app.render();
    });
  }

  /**
   * Attach movie setting change listeners
   */
  private attachMovieSettingListeners(): void {
    const settings = this.container.get<GlobalSettings>("settings");
    const uiFacade = this.container.get<UIFacade>("ui");

    this.attachInputChange("movieResolution", (element) => {
      settings.movieResolution = parseMovieResolution(element.value);
    });
    this.attachInputChange("interpolationMode", (element) => {
      settings.interpolationMode = element.value as InterpolationMode;
    });
    this.attachInputChange("stopMotionInterpolate", () =>
      uiFacade.updateInterpolationModeAvailability()
    );
    uiFacade.updateInterpolationModeAvailability();
  }

  /**
   * Attach button click listeners
   */
  private attachButtonListeners(): void {
    const actionManager = this.container.get<ActionManager>("actionManager");
    const graphOps = this.container.get<GraphOperationsService>("graphOperations");
    const fileService = this.container.get<FileService>("fileService");

    // Selection action buttons - simplified pattern
    this.attachButtonClick("clearSelectionButton", () => {
      actionManager.addAction(new ClearSelectionAction());
    });

    this.attachButtonClick("selectAllButton", () => {
      actionManager.addAction(new SelectAllNodesAction());
    });

    this.attachButtonClick("invertSelectionButton", () => {
      actionManager.addAction(new InvertSelectionAction());
    });

    // Clear canvas button
    this.attachButtonClick("clearCanvasButton", () => {
      graphOps.clearGraph();
    });

    // Clear saved state button
    this.attachButtonClick("clearSavedStateButton", () => {
      if (confirm("Are you sure you want to clear the saved state? This action cannot be undone.")) {
        const StorageService = this.container.get<any>("StorageService");
        if (StorageService) {
          StorageService.clearState();
          alert("Saved state has been cleared. The current canvas will be saved when you leave or reload the page.");
        }
      }
    });

    // File operations
    this.attachButtonClick("exportGraphButton", () => fileService.exportGraph());
    this.attachButtonClick("saveImageButton", () => this.saveCanvasAsImage());
    this.attachButtonClick("saveSvgButton", () => fileService.saveGraphAsSvg());
    this.attachInputChange("import", () => this.importGraph());

    // Stop-motion recording buttons
    this.attachButtonClick("startStopMotionBtn", () =>
      this.startStopMotionRecording()
    );
    this.attachButtonClick("captureFrameBtn", () =>
      this.captureStopMotionFrame()
    );
    this.attachButtonClick("removeLastFrameBtn", () =>
      this.removeLastStopMotionFrame()
    );
    this.attachButtonClick("stopStopMotionBtn", () =>
      this.stopStopMotionRecording()
    );
    this.attachButtonClick("createStopMotionMovieBtn", () =>
      this.createStopMotionMovie()
    );
    this.attachButtonClick("clearStopMotionFramesBtn", () =>
      this.clearStopMotionFrames()
    );

    // Graph manipulation buttons
    this.attachButtonClick("removeDuplicateEdges", () => {
      graphOps.removeDuplicateEdges();
    });

    this.attachButtonClick("removeSelfEdges", () => {
      graphOps.removeSelfEdges();
    });

    // Simulation buttons
    this.attachButtonClick("forceBalanceStep", () => {
      const simulations = this.container.get<any>("simulations");
      const uiFacade = this.container.get<UIFacade>("ui");
      const nSteps = uiFacade.getInputValueAsNumber("nForceBalanceSteps") || 1;

      actionManager.addAction(
        new GraphMutationAction(() => {
          for (let i = 0; i < nSteps; i++) {
            simulations.doForceBalanceStep();
          }
        })
      );
    });

    this.attachButtonClick("positionEquilibrationStep", () => {
      const simulations = this.container.get<any>("simulations");
      const uiFacade = this.container.get<UIFacade>("ui");
      const nSteps =
        uiFacade.getInputValueAsNumber("nPositionEquilibrationSteps") || 1;

      actionManager.addAction(
        new GraphMutationAction(() => {
          for (let i = 0; i < nSteps; i++) {
            simulations.doPositionEquilibrationStep();
          }
        })
      );
    });

    // Topology buttons
    this.attachButtonClick("sideChainGenerationButton", () =>
      this.generateSideChains()
    );
    this.attachButtonClick("bifunctionalRemoval", () =>
      graphOps.removeBifunctionalNodes()
    );
    this.attachInputChange("mergeConnectionColor", (element) =>
      graphOps.mergeEdgesByColor(element.value)
    );
  }

  /**
   * Import a graph from a JSON file
   */
  private importGraph(): void {
    const fileInput = document.getElementById("import") as HTMLInputElement;
    const file = fileInput.files?.[0];
    
    if (!file) return;
    fileInput.value = ""; // allow importing the same file again

    const fileService = this.container.get<FileService>("fileService");
    fileService.importGraph(file);
  }

  /**
   * Save the canvas as a PNG image (high-res with scaling)
   */
  private saveCanvasAsImage(): void {
    const fileService = this.container.get<FileService>("fileService");
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    const settings = this.container.get<GlobalSettings>("settings");
    const app = this.container.get<Application>("app");
    const graph = this.container.get<Graph>("graph");

    // Use canvas scaling helper
    canvasFacade.withScaledCanvas(
      () => fileService.saveCanvasAsImage(),
      settings.imageScaleFactor,
      app,
      graph,
      settings
    );
  }

  /**
   * Generate side chains on selected nodes
   */
  private generateSideChains(): void {
    const uiFacade = this.container.get<UIFacade>("ui");

    this.container
      .get<GraphOperationsService>("graphOperations")
      .generateSideChains(
        uiFacade.getInputValueAsNumber("sideChainLength") || 37.5,
        uiFacade.getInputValueAsNumber("sideChainProb"),
        uiFacade.getInputValueAsNumber("sideChainLengthRandomness"),
        uiFacade.getInputValueAsNumber("sideChainAngleRandomness")
      );
  }

  /**
   * Start stop-motion recording
   */
  private startStopMotionRecording(): void {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    const existingFrames = movieFacade.getStopMotionFrameCount();
    if (
      existingFrames > 0 &&
      !confirm(`Starting a new recording discards the ${existingFrames} frames captured before. Continue?`)
    ) {
      return;
    }

    movieFacade.startStopMotionRecording();

    // Update UI
    const startBtn = document.getElementById("startStopMotionBtn") as HTMLButtonElement;
    const captureBtn = document.getElementById("captureFrameBtn") as HTMLButtonElement;
    const removeBtn = document.getElementById("removeLastFrameBtn") as HTMLButtonElement;
    const stopBtn = document.getElementById("stopStopMotionBtn") as HTMLButtonElement;
    const clearBtn = document.getElementById("clearStopMotionFramesBtn") as HTMLButtonElement;

    if (startBtn) startBtn.disabled = true;
    if (captureBtn) captureBtn.disabled = false;
    if (removeBtn) removeBtn.disabled = false;
    if (stopBtn) stopBtn.disabled = false;
    if (clearBtn) clearBtn.disabled = true;

    uiFacade.updateStopMotionIndicator("Recording... (0 frames)", "red");
    uiFacade.updateMovieStatus("Stop-motion recording started. Capture frames by clicking 'Capture Frame'.");
  }

  /**
   * Capture a stop-motion frame
   */
  private captureStopMotionFrame(): void {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    if (!movieFacade.isStopMotionRecording()) {
      alert("Not currently recording. Click 'Start Recording' first.");
      return;
    }

    // Get the current frame duration setting
    const duration = uiFacade.getInputValueAsNumber("stopMotionFrameDuration");
    console.log(`Capturing frame with duration: ${duration}ms`);

    const frameCount = movieFacade.captureStopMotionFrame(duration);
    uiFacade.updateStopMotionIndicator(`Recording... (${frameCount} frames)`, "red");
    uiFacade.updateMovieStatus(`Frame ${frameCount} captured with duration: ${duration}ms.`);
  }

  /**
   * Remove the last captured stop-motion frame
   */
  private removeLastStopMotionFrame(): void {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    const frameCount = movieFacade.removeLastStopMotionFrame();
    
    if (movieFacade.isStopMotionRecording()) {
      uiFacade.updateStopMotionIndicator(`Recording... (${frameCount} frames)`, "red");
    } else {
      uiFacade.updateStopMotionIndicator(
        frameCount > 0 ? `Ready (${frameCount} frames)` : "Not recording",
        frameCount > 0 ? "green" : "black"
      );
    }
    
    uiFacade.updateMovieStatus(
      frameCount > 0 ? `Last frame removed. ${frameCount} frames remaining.` : "All frames removed."
    );
  }

  /**
   * Stop stop-motion recording
   */
  private stopStopMotionRecording(): void {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    const frameCount = movieFacade.stopStopMotionRecording();

    // Update UI
    const startBtn = document.getElementById("startStopMotionBtn") as HTMLButtonElement;
    const captureBtn = document.getElementById("captureFrameBtn") as HTMLButtonElement;
    const removeBtn = document.getElementById("removeLastFrameBtn") as HTMLButtonElement;
    const stopBtn = document.getElementById("stopStopMotionBtn") as HTMLButtonElement;
    const clearBtn = document.getElementById("clearStopMotionFramesBtn") as HTMLButtonElement;

    if (startBtn) startBtn.disabled = false;
    if (captureBtn) captureBtn.disabled = true;
    if (removeBtn) removeBtn.disabled = frameCount === 0;
    if (stopBtn) stopBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = frameCount === 0;

    uiFacade.updateStopMotionIndicator(
      frameCount > 0 ? `Ready (${frameCount} frames)` : "Not recording",
      frameCount > 0 ? "green" : "black"
    );
    uiFacade.updateMovieStatus(`Recording stopped. ${frameCount} frames captured.`);
  }

  /**
   * Create and download stop-motion movie
   */
  private async createStopMotionMovie(): Promise<void> {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    const frameCount = movieFacade.getStopMotionFrameCount();
    if (frameCount === 0) {
      alert("No frames captured! Capture some frames first.");
      return;
    }

    // The canvas is in use while encoding: prevent changes to it
    const controls = document.getElementById("controls");
    controls?.setAttribute("inert", "");
    try {
      await movieFacade.createStopMotionMovie(uiFacade.getInputChecked("stopMotionInterpolate"));
    } catch (error) {
      alert(`Error creating movie: ${error}`);
    } finally {
      controls?.removeAttribute("inert");
    }
  }

  /**
   * Clear all stop-motion frames
   */
  private clearStopMotionFrames(): void {
    const movieFacade = this.container.get<MovieFacade>("movie");
    const uiFacade = this.container.get<UIFacade>("ui");

    if (!confirm("Are you sure you want to clear all captured frames? This cannot be undone.")) {
      return;
    }

    movieFacade.clearStopMotionFrames();

    // Update UI
    const removeBtn = document.getElementById("removeLastFrameBtn") as HTMLButtonElement;
    const clearBtn = document.getElementById("clearStopMotionFramesBtn") as HTMLButtonElement;

    if (removeBtn) removeBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;

    uiFacade.updateStopMotionIndicator("Not recording", "black");
    uiFacade.updateMovieStatus("All frames cleared.");
  }
}
