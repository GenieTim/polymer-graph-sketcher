import { ClickModifiers, getClickModifiers } from "./InteractionMode";
import { VertexPairMode } from "./VertexPairMode";
import { Point } from "../models";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Drawable, PartialLine } from "../rendering";

/**
 * Base for modes that connect vertices, with a preview of the connections
 * that a click would create
 */
export abstract class ConnectMode extends VertexPairMode {
  private cursorPosition: Point | null = null;
  private modifiers: ClickModifiers = {};
  /** Whether there was a preview when last checked, which then may have to be removed */
  private hadPreview = false;

  /**
   * Handle mouse move events to track cursor position
   * @returns true if render is needed
   */
  onMouseMove(event: MouseEvent): boolean {
    this.cursorPosition = this.container
      .get<CanvasFacade>("canvas")
      .clientToCanvasCoordinates(event.clientX, event.clientY);
    return this.onModifiersChange(getClickModifiers(event));
  }

  /**
   * Pressing Shift changes which connections a click creates
   * @returns true if render is needed
   */
  onModifiersChange(modifiers: ClickModifiers): boolean {
    this.modifiers = modifiers;
    const hasPreview = this.getPartners(modifiers).length > 0;
    const needsRender = hasPreview || this.hadPreview;
    this.hadPreview = hasPreview;
    return needsRender;
  }

  onEnter(): void {
    this.cursorPosition = null;
  }

  onExit(): void {
    this.cursorPosition = null;
  }

  /**
   * Get temporary drawable elements (partial connections to the cursor)
   * These are only rendered in normal view, not during exports
   */
  getTemporaryDrawables(): Drawable[] {
    const cursorPosition = this.cursorPosition;
    if (!cursorPosition) {
      return [];
    }

    return this.getPartners(this.modifiers).map(
      (node) =>
        new PartialLine(
          new Point(node.coordinates.x, node.coordinates.y),
          cursorPosition,
          1, // full progress
          false, // not zigzagged
          "#888", // gray color to indicate partial/temporary
          2 // line width
        )
    );
  }
}
