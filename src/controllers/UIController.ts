import { Container } from "../core/Container";
import { GraphMutationAction, SelectNodesAction, Action, ActionManager } from "../actions";
import { Graph, Node } from "../models";
import { Colour } from "../utils/Colour";
import { GraphOperationsService, FileService, type SelectionService } from "../services";
import { GlobalSettings, InterpolationMode } from "../utils";
import { parseMovieResolution } from "../utils/GlobalSettings";
import { CanvasFacade } from "../facades/CanvasFacade";
import type { UIFacade } from "../facades/UIFacade";
import { showToast } from "../ui/toast";

/**
 * Controller for the inputs of the page that are not properties of items, and for the buttons
 * that use them. Buttons and menus that only run a command are handled by `src/ui`.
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
    this.attachCanvasSizeListeners();
    this.attachMovieSettingListeners();
    this.attachButtonListeners();
  }

  /**
   * Attach canvas size change listeners
   */
  private attachCanvasSizeListeners(): void {
    const actionManager = this.container.get<ActionManager>("actionManager");
    const settings = this.container.get<GlobalSettings>("settings");
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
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
    const graphOps = this.container.get<GraphOperationsService>("graphOperations");
    const uiFacade = this.container.get<UIFacade>("ui");

    this.attachInputChange("import", () => this.importGraph());
    this.attachButtonClick("sideChainGenerationButton", () => this.generateSideChains());
    this.attachButtonClick("mergeEdgesButton", () =>
      graphOps.mergeEdgesByColor(uiFacade.getInputValue("mergeConnectionColor"))
    );
    this.attachButtonClick("selectByStrokeButton", () =>
      this.selectVerticesByStroke(uiFacade.getInputValue("selectVerticesStroke"))
    );
  }

  /**
   * Select the vertices with a stroke colour similar to the given one
   */
  private selectVerticesByStroke(color: string): void {
    const target = Colour.hex2lab(color);
    const nodes = this.container
      .get<Graph>("graph")
      .getAllNodes()
      .filter((node) => {
        const stroke = Colour.toOpaqueHex(node.strokeColor);
        return stroke !== null && Colour.deltaE00(Colour.hex2lab(stroke), target) < 10;
      });
    this.container
      .get<ActionManager>("actionManager")
      .addAction(new SelectNodesAction(nodes, true));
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
    void fileService.importGraph(file);
  }

  /**
   * Generate side chains on selected nodes
   */
  private generateSideChains(): void {
    const uiFacade = this.container.get<UIFacade>("ui");
    const selection = this.container.get<SelectionService>("selection");
    if (selection.getItemsOfClass(Node).length === 0) {
      showToast("Select the vertices of the backbone first.", "error");
      return;
    }

    this.container
      .get<GraphOperationsService>("graphOperations")
      .generateSideChains(
        uiFacade.getInputValueAsNumber("sideChainLength") || 37.5,
        uiFacade.getInputValueAsNumber("sideChainProb"),
        uiFacade.getInputValueAsNumber("sideChainLengthRandomness"),
        uiFacade.getInputValueAsNumber("sideChainAngleRandomness")
      );
  }
}
