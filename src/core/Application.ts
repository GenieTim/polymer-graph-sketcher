import { Container } from "./Container";
import { ObservableValue } from "./Observable";
import { Drawable, Rectangle, Circle, ClippedGroup } from "../rendering";
import { CanvasFacade } from "../facades/CanvasFacade";
import { createHighlight } from "../rendering/highlight";
import { Arrow, Edge, Graph, Node, Point } from "../models";
import { SelectionService } from "../services";
import { createGridDrawables } from "../services/SnappingService";
import type { ViewportService } from "../services/ViewportService";
import { UIFacade } from "../facades/UIFacade";
import { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import type { GlobalSettings } from "../utils/GlobalSettings";

/** Distance between the edge of the canvas and the border, in canvas units. Nothing of the graph is visible there. */
const FRAME_MARGIN = 10;

/**
 * What to draw around the graph
 */
export interface RenderOptions {
  /** Leave the background out, and cut the graph off where the frame would hide it */
  transparentBackground: boolean;
  includeBorder: boolean;
}

/** Elements to draw in addition to the graph */
interface ExtraLayers {
  belowGraph?: Drawable[];
  /** Above the edges and arrows */
  belowNodes?: Drawable[];
}

/** The drawables of the graph itself */
interface GraphLayers {
  connections: Drawable[];
  nodes: Drawable[];
}

const SELECTED_CONNECTION_COLOUR = "rgba(255, 0, 0, 0.35)";

/** How the graph looks on screen, and in movies */
const SCREEN_RENDER_OPTIONS: RenderOptions = {
  transparentBackground: false,
  includeBorder: true,
};

/**
 * Main Application class that coordinates the entire application
 * This is the central coordinator that manages the application lifecycle
 */
export class Application {
  private container: Container;

  // Observable state
  public elementsToDraw = new ObservableValue<Drawable[]>([]);
  public renderModeInteractive = new ObservableValue<boolean>(true);

  constructor(container: Container) {
    this.container = container;
  }

  /**
   * Initialize the application
   */
  initialize(): void {
    const canvasFacade = this.container.get<any>("canvas");
    const settings = this.container.get<any>("settings");

    // Set up initial canvas size
    canvasFacade.resize(settings.canvasSize.x, settings.canvasSize.y);

    // Initial render
    this.render();
  }

  /**
   * Trigger a complete re-render of the application
   * This is the central method that updates the visual state
   *
   * @param scaling - Optional scaling factors for x and y axes
   * @param extraElements - Optional additional drawable elements to insert after edges but before nodes
   */
  render(scaling = { x: 1, y: 1 }, extraElements: Drawable[] = []): void {
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    const graph = this.container.get<Graph>("graph");
    const selection = this.container.get<SelectionService>("selection");
    const uiFacade = this.container.get<UIFacade>("ui");

    // Get effective scaling from the ScalingService
    const scalingService = canvasFacade.getScalingService();
    const effectiveScaling = scalingService.getEffectiveScaling(scaling);
    const scalingFactor1D = scalingService.get1DScalingFactor(scaling);
    const canvas = canvasFacade.canvas;
    const isInteractive = this.renderModeInteractive.value;
    const viewport = this.container.has("viewport")
      ? this.container.get<ViewportService>("viewport")
      : null;

    const graphLayers = this.createGraphLayers(graph);
    const create = (layers: ExtraLayers) =>
      this.createElements(
        graphLayers,
        { x: canvas.width, y: canvas.height },
        effectiveScaling,
        scalingFactor1D,
        layers,
        SCREEN_RENDER_OPTIONS
      );
    const graphElements = create({ belowNodes: extraElements });
    let elements = graphElements;

    // Nothing of this is drawn during exports
    if (isInteractive) {
      viewport?.updateDisplayedSize(); // the size of the canvas may have changed
      const pixelSize = canvasFacade.getPixelSize();
      const selectedItems = selection.getItemsIn(graph);
      const mode = this.container.get<InteractionModeFactory>("modeFactory").getCurrentMode();
      const belowGraph = createGridDrawables(pixelSize);
      const belowNodes = [
        ...selectedItems
          .filter((item) => item instanceof Edge || item instanceof Arrow)
          .map((item) => createHighlight(graph, item, SELECTED_CONNECTION_COLOUR, pixelSize)),
        ...(mode?.getTemporaryDrawables?.() ?? []),
      ];
      if (belowGraph.length > 0 || belowNodes.length > 0) {
        elements = create({ belowGraph, belowNodes: [...extraElements, ...belowNodes] });
      }

      // Selection circles
      const selectedNodes = selectedItems.filter((item) => item instanceof Node);
      elements = [
        ...elements,
        ...selectedNodes.map(
          ({ coordinates, radius }) =>
            new Circle(
              new Point(coordinates.x, coordinates.y),
              radius * scalingFactor1D * 1.5,
              2.0 * pixelSize * scalingFactor1D,
              "transparent",
              "red"
            )
        ),
      ];
    }

    // Update observable state
    this.elementsToDraw.value = elements;

    // Draw. Movies may capture the actual canvas, so leave the interactive elements to the
    // viewport, if there is one.
    if (viewport && isInteractive) {
      canvasFacade.draw(graphElements);
      viewport.draw(elements);
    } else {
      viewport?.showActualCanvas();
      canvasFacade.draw(elements);
    }

    // Update stats
    uiFacade.updateGraphStats(
      graph.getNrOfNodes(),
      graph.getNrOfEdges(),
      graph.getNrOfArrows()
    );
  }

  /**
   * Get what to draw for an export, in canvas units.
   * Changes neither the graph nor the canvas, and contains no selection or temporary elements.
   */
  getExportElements(options: RenderOptions): Drawable[] {
    const { canvasSize } = this.container.get<GlobalSettings>("settings");
    const graphLayers = this.createGraphLayers(this.container.get<Graph>("graph"));
    return this.createElements(graphLayers, canvasSize, { x: 1, y: 1 }, 1, {}, options);
  }

  private createGraphLayers(graph: Graph): GraphLayers {
    return { connections: graph.createConnectionDrawables(), nodes: graph.createNodeDrawables() };
  }

  /**
   * Create the drawables of the graph and its surroundings
   *
   * @param graphLayers - The drawables of the graph
   * @param size - The size of the area to draw on
   * @param scaling - The scaling of that area along each axis
   * @param scalingFactor1D - The scaling of line widths
   * @param layers - Elements to draw in addition to the graph
   */
  private createElements(
    { connections, nodes }: GraphLayers,
    size: { x: number; y: number },
    scaling: { x: number; y: number },
    scalingFactor1D: number,
    { belowGraph = [], belowNodes = [] }: ExtraLayers,
    options: RenderOptions
  ): Drawable[] {
    const { backgroundColor, borderColor } = this.container.get<GlobalSettings>("settings");

    const graphElements = [...belowGraph, ...connections, ...belowNodes, ...nodes];
    const elements: Drawable[] = [];

    if (options.transparentBackground) {
      // There is no colour to hide the edges that leave the canvas with, so cut them off instead
      const margin = FRAME_MARGIN * scalingFactor1D;
      elements.push(
        new ClippedGroup(
          { x: margin, y: margin },
          size.x - 2 * margin,
          size.y - 2 * margin,
          graphElements
        )
      );
    } else {
      elements.push(
        // Background
        new Rectangle(
          { x: 0, y: 0 },
          size.x,
          size.y,
          0, // lineWidth
          "transparent", // strokeColor
          backgroundColor // fillColor
        ),
        ...graphElements,
        // Border to hide edges (thick border with background color); half of it is outside the canvas
        new Rectangle(
          { x: 0, y: 0 },
          size.x,
          size.y,
          2 * FRAME_MARGIN * scalingFactor1D, // lineWidth
          backgroundColor, // strokeColor (same as background)
          null // fillColor (transparent)
        )
      );
    }

    if (options.includeBorder) {
      // Black border (inner rectangle)
      elements.push(
        new Rectangle(
          { x: FRAME_MARGIN * scaling.x, y: FRAME_MARGIN * scaling.y },
          size.x - 2 * FRAME_MARGIN * scaling.x,
          size.y - 2 * FRAME_MARGIN * scaling.y,
          4.0 * scalingFactor1D, // lineWidth
          borderColor, // strokeColor
          null // fillColor (transparent)
        )
      );
    }

    return elements;
  }

  /**
   * Clean up resources
   */
  destroy(): void {
    this.elementsToDraw.clearObservers();
    this.renderModeInteractive.clearObservers();
  }
}
