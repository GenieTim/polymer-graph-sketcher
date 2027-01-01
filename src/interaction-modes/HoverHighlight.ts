import type { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import type { Arrow, Edge, Graph, Node } from "../models";
import type { Drawable } from "../rendering";
import { createHighlight } from "../rendering/highlight";

/**
 * Keeps track of the item below the mouse, to show what a click would affect
 */
export class HoverHighlight {
  private item: Node | Edge | Arrow | null = null;

  /**
   * @param colour - The colour of the highlight, should be transparent
   */
  constructor(
    private graph: Graph,
    private container: Container,
    private colour: string
  ) {}

  /** The item below the mouse, unless it was deleted meanwhile */
  get current(): Node | Edge | Arrow | null {
    return this.item && this.graph.hasItem(this.item) ? this.item : null;
  }

  /**
   * Follow the mouse
   * @returns true if render is needed
   */
  update(event: MouseEvent): boolean {
    const canvas = this.container.get<CanvasFacade>("canvas");
    if (event.target !== canvas.canvas) {
      return this.clear(); // above a menu, for example
    }
    const { x, y } = canvas.clientToCanvasCoordinates(event.clientX, event.clientY);
    return this.set(this.graph.findItemByCoordinates(x, y, canvas.getPixelSize()));
  }

  /**
   * @returns true if render is needed
   */
  clear(): boolean {
    return this.set(null);
  }

  getDrawables(): Drawable[] {
    const item = this.current;
    const pixelSize = this.container.get<CanvasFacade>("canvas").getPixelSize();
    return item ? [createHighlight(this.graph, item, this.colour, pixelSize)] : [];
  }

  private set(item: Node | Edge | Arrow | null): boolean {
    const hasChanged = item !== this.item;
    this.item = item;
    return hasChanged;
  }
}
