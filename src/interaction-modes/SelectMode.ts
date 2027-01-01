import { HoverHighlight } from "./HoverHighlight";
import {
  ClickModifiers,
  InteractionMode,
  getClickModifiers,
  isAdditive,
} from "./InteractionMode";
import {
  Action,
  ActionManager,
  ClearSelectionAction,
  SelectNodesAction,
  UnselectNodesAction,
} from "../actions";
import type { Application } from "../core/Application";
import type { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Arrow, Edge, Graph, Node, Point } from "../models";
import { Drawable, Rectangle } from "../rendering";
import type { SelectionService } from "../services/SelectionService";

const HOVER_COLOUR = "rgba(0, 102, 204, 0.25)";

/**
 * Select mode - selects vertices, edges and arrows by clicking on them, whole chains by
 * double-clicking, or vertices by dragging a rectangle around them.
 * All replace the selection, unless Shift (or Cmd/Ctrl) is held: then, a click toggles the
 * item, and the others add to the selection.
 */
export class SelectMode implements InteractionMode {
  name = "select";
  
  // Rectangle selection state
  private rectangleStart: Point | null = null;
  private currentPoint: Point | null = null;

  private hover: HoverHighlight;
  /** What the last click did, in case it turns out to be the first one of a double-click */
  private lastClickAction: Action | null = null;

  constructor(
    private graph: Graph,
    private selection: SelectionService,
    private container: Container
  ) {
    this.hover = new HoverHighlight(graph, container, HOVER_COLOUR);
  }

  onCanvasClick(
    point: Point,
    actionManager: ActionManager,
    modifiers: ClickModifiers = {}
  ): void {
    const previousAction = actionManager.lastAction;
    const clickedItem = this.findItem(point);
    const additive = isAdditive(modifiers);

    if (!clickedItem) {
      if (!additive) {
        actionManager.addAction(new ClearSelectionAction());
      }
    } else if (additive && this.selection.hasItem(clickedItem)) {
      actionManager.addAction(new UnselectNodesAction([clickedItem]));
    } else {
      actionManager.addAction(new SelectNodesAction([clickedItem], !additive));
    }
    this.lastClickAction =
      actionManager.lastAction !== previousAction ? actionManager.lastAction : null;
  }

  /**
   * Select the whole chain. This replaces what the first click did, in the history, too.
   */
  onDoubleClick(
    point: Point,
    actionManager: ActionManager,
    modifiers: ClickModifiers = {}
  ): void {
    const item = this.findItem(point);
    if (!item) {
      return;
    }
    const chain = this.graph.deepConnectedTo(
      item instanceof Node ? item : this.graph.getNode(item.fromId)
    );
    const createAction = () => new SelectNodesAction(chain, !isAdditive(modifiers));
    if (this.lastClickAction && actionManager.lastAction === this.lastClickAction) {
      actionManager.replaceLastAction(createAction);
    } else {
      actionManager.addAction(createAction());
    }
    this.lastClickAction = null;
  }

  private findItem({ x, y }: Point): Node | Edge | Arrow | null {
    const pixelSize = this.container.get<CanvasFacade>("canvas").getPixelSize();
    return this.graph.findItemByCoordinates(x, y, pixelSize);
  }

  onMouseDown(event: MouseEvent): void {
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    const point = canvasFacade.clientToCanvasCoordinates(event.clientX, event.clientY);
    
    // Dragging a node is handled by the CanvasController. Everywhere else, also on edges,
    // a drag selects with a rectangle.
    this.rectangleStart = this.findItem(point) instanceof Node ? null : point;
    this.currentPoint = this.rectangleStart;
  }

  onMouseMove(event: MouseEvent): boolean {
    if (!this.rectangleStart) {
      return this.hover.update(event);
    }

    this.hover.clear();
    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    this.currentPoint = canvasFacade.clientToCanvasCoordinates(event.clientX, event.clientY);
    
    // Request render - the rectangle will be drawn via getTemporaryDrawables
    return true;
  }

  onMouseLeave(): boolean {
    return this.hover.clear();
  }

  getCursor(): string {
    return this.hover.current ? "pointer" : "default";
  }

  onMouseUp(event: MouseEvent): void {
    if (!this.rectangleStart) {
      return;
    }

    const canvasFacade = this.container.get<CanvasFacade>("canvas");
    const finalPoint = canvasFacade.clientToCanvasCoordinates(event.clientX, event.clientY);
    const actionManager = this.container.get<ActionManager>("actionManager");
    
    const { minX, maxX, minY, maxY } = this.getBounds(this.rectangleStart, finalPoint);

    // Find all nodes within the rectangle
    const nodesInRectangle = this.graph.getAllNodes().filter((node: Node) => {
      return node.coordinates.x >= minX && 
             node.coordinates.x <= maxX && 
             node.coordinates.y >= minY && 
             node.coordinates.y <= maxY;
    });
    
    this.onDragCancel(); // the rectangle is not needed anymore
    const action = new SelectNodesAction(nodesInRectangle, !isAdditive(getClickModifiers(event)));
    actionManager.addAction(action);
    if (actionManager.lastAction !== action) {
      // It had no effect, so nothing has removed the rectangle from the screen yet
      this.container.get<Application>("app").render();
    }
  }

  /** The rectangle between two opposite corners, in whichever direction it was dragged */
  private getBounds(a: Point, b: Point) {
    return {
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minY: Math.min(a.y, b.y),
      maxY: Math.max(a.y, b.y),
    };
  }

  onExit(): void {
    this.onDragCancel();
    this.hover.clear();
    this.lastClickAction = null;
  }

  /**
   * Remove the selection rectangle
   */
  onDragCancel(): void {
    this.rectangleStart = null;
    this.currentPoint = null;
  }

  /**
   * Get temporary drawable elements (selection rectangle during drag, else what a click hits)
   */
  getTemporaryDrawables(): Drawable[] {
    if (!this.rectangleStart || !this.currentPoint) {
      return this.hover.getDrawables();
    }

    const { minX, maxX, minY, maxY } = this.getBounds(this.rectangleStart, this.currentPoint);
    return [
      new Rectangle(
        new Point(minX, minY),
        maxX - minX,
        maxY - minY,
        2 * this.container.get<CanvasFacade>("canvas").getPixelSize(),
        "#0066cc",
        "rgba(0, 102, 204, 0.1)",
        true // dashed
      )
    ];
  }
}
