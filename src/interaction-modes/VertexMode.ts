import { ClickModifiers, InteractionMode, getClickModifiers } from "./InteractionMode";
import { ActionManager, AddNodeAction } from "../actions";
import type { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Graph, Point } from "../models";
import { Circle, Drawable } from "../rendering";
import {
  SnapResult,
  createGuideDrawables,
  isSnappingEnabled,
  snapPoint,
} from "../services/SnappingService";
import { GlobalSettings } from "../utils/GlobalSettings";

/**
 * Vertex mode - creates new nodes on click. If they snap to something, a preview shows where.
 */
export class VertexMode implements InteractionMode {
  name = "vertex";
  /** The mouse position, if it is above the canvas */
  private cursorPosition: Point | null = null;
  private modifiers: ClickModifiers = {};

  constructor(
    private nodeCounter: { value: number },
    private graph: Graph,
    private container: Container
  ) {}

  onCanvasClick(
    point: Point,
    actionManager: ActionManager,
    modifiers: ClickModifiers = {}
  ): void {
    const position = this.snap(point, modifiers).point;
    actionManager.addAction(new AddNodeAction(this.nodeCounter.value, position));
    this.nodeCounter.value += 1;
  }

  onMouseMove(event: MouseEvent): boolean {
    const hadPreview = this.cursorPosition !== null;
    const canvas = this.container.get<CanvasFacade>("canvas");
    this.cursorPosition =
      event.target === canvas.canvas
        ? canvas.clientToCanvasCoordinates(event.clientX, event.clientY)
        : null;
    this.modifiers = getClickModifiers(event);
    return isSnappingEnabled() && (hadPreview || this.cursorPosition !== null);
  }

  onMouseLeave(): boolean {
    const hadPreview = this.cursorPosition !== null;
    this.cursorPosition = null;
    return isSnappingEnabled() && hadPreview;
  }

  onModifiersChange(modifiers: ClickModifiers): boolean {
    this.modifiers = modifiers;
    return isSnappingEnabled() && this.cursorPosition !== null;
  }

  onExit(): void {
    this.cursorPosition = null;
  }

  getTemporaryDrawables(): Drawable[] {
    if (!this.cursorPosition || !isSnappingEnabled() || this.modifiers.alt) {
      return [];
    }
    const { point, guides } = this.snap(this.cursorPosition, this.modifiers);
    const { radius, strokeWidth } = GlobalSettings.instance.defaultStyle.vertex;
    const pixelSize = this.container.get<CanvasFacade>("canvas").getPixelSize();
    return [
      ...createGuideDrawables(guides, pixelSize),
      new Circle(point, radius, strokeWidth, "transparent", "rgba(128, 128, 128, 0.5)"),
    ];
  }

  private snap(point: Point, { alt }: ClickModifiers): SnapResult {
    const pixelSize = this.container.get<CanvasFacade>("canvas").getPixelSize();
    return snapPoint(point, this.graph, { pixelSize, disabled: alt });
  }
}
