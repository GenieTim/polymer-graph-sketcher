import { HoverHighlight } from "./HoverHighlight";
import { InteractionMode } from "./InteractionMode";
import { ActionManager, DeleteItemsAction } from "../actions";
import type { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Arrow, Edge, Graph, Node, Point } from "../models";
import type { Drawable } from "../rendering";
import { createHighlight } from "../rendering/highlight";

/** The colour of what is about to be deleted */
const ERASER_COLOUR = "rgba(255, 120, 0, 0.5)";

/** The distance between the points at which a stroke is checked for items, in pixels on the screen */
const STROKE_STEP = 3;

/**
 * Eraser mode - deletes the vertex, arrow or edge that is clicked on, or everything that
 * the mouse is dragged across. The latter is only marked until the mouse is released.
 */
export class EraserMode implements InteractionMode {
  name = "eraser";
  readonly handlesDragOnNodes = true;

  private hover: HoverHighlight;
  /** Up to where the current stroke was checked for items */
  private strokePoint: Point | null = null;
  private marked = new Set<Node | Arrow | Edge>();

  constructor(
    private graph: Graph,
    private container: Container
  ) {
    this.hover = new HoverHighlight(graph, container, ERASER_COLOUR);
  }

  onCanvasClick(point: Point, actionManager: ActionManager): void {
    const item = this.graph.findItemByCoordinates(point.x, point.y, this.canvas.getPixelSize());
    if (item) {
      actionManager.addAction(new DeleteItemsAction([item]));
    }
  }

  onMouseDown(event: MouseEvent): void {
    this.strokePoint = this.getPoint(event);
    this.marked.clear();
    this.markAt(this.strokePoint, this.canvas.getPixelSize());
  }

  onMouseMove(event: MouseEvent): boolean {
    if (!this.strokePoint) {
      return this.hover.update(event);
    }

    const needsRender = this.hover.clear();
    const previousCount = this.marked.size;
    const from = this.strokePoint;
    const to = this.getPoint(event);
    const pixelSize = this.canvas.getPixelSize();
    const steps = Math.ceil(
      Math.hypot(to.x - from.x, to.y - from.y) / (STROKE_STEP * pixelSize)
    );
    for (let i = 1; i <= steps; i++) {
      const progress = i / steps;
      this.markAt(
        new Point(from.x + (to.x - from.x) * progress, from.y + (to.y - from.y) * progress),
        pixelSize
      );
    }
    this.strokePoint = to;
    return needsRender || this.marked.size > previousCount;
  }

  onMouseUp(): void {
    // Some may have been deleted meanwhile, by undoing their creation with the keyboard
    const items = this.getMarkedItems();
    this.onDragCancel();
    this.container.get<ActionManager>("actionManager").addAction(new DeleteItemsAction(items));
  }

  onDragCancel(): void {
    this.strokePoint = null;
    this.marked.clear();
  }

  onMouseLeave(): boolean {
    return this.hover.clear();
  }

  onExit(): void {
    this.onDragCancel();
    this.hover.clear();
  }

  getCursor(): string {
    return this.hover.current ? "pointer" : "crosshair";
  }

  getTemporaryDrawables(): Drawable[] {
    const pixelSize = this.canvas.getPixelSize();
    return [
      ...this.hover.getDrawables(),
      ...this.getMarkedItems().map((item) =>
        createHighlight(this.graph, item, ERASER_COLOUR, pixelSize)
      ),
    ];
  }

  private get canvas(): CanvasFacade {
    return this.container.get<CanvasFacade>("canvas");
  }

  private getPoint(event: MouseEvent): Point {
    return this.canvas.clientToCanvasCoordinates(event.clientX, event.clientY);
  }

  private getMarkedItems(): (Node | Arrow | Edge)[] {
    return [...this.marked].filter((item) => this.graph.hasItem(item));
  }

  /**
   * Mark what is at a point: the vertex or, if there is none, all arrows and edges
   */
  private markAt({ x, y }: Point, pixelSize: number): void {
    const node = this.graph.findNodeByCoordinates(x, y, pixelSize);
    const items = node ? [node] : this.graph.findConnectionsByCoordinates(x, y, pixelSize);
    items.forEach((item) => this.marked.add(item));
  }
}
