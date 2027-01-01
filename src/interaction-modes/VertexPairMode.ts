import { ClickModifiers, InteractionMode } from "./InteractionMode";
import { ActionManager, ClearSelectionAction, SelectNodesAction } from "../actions";
import type { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Graph, Node, Point } from "../models";
import type { SelectionService } from "../services/SelectionService";

/**
 * Base for modes that work on pairs of vertices: the first click chooses the start
 * vertex, each further one applies the mode to the start and the clicked vertex, and
 * continues from the latter.
 *
 * The start vertex is the selected one; selected edges and arrows do not matter. If several are selected, e.g. by another mode,
 * there is no start vertex; only a Shift-click applies the mode to all of them.
 */
export abstract class VertexPairMode implements InteractionMode {
  abstract name: string;

  constructor(
    protected graph: Graph,
    protected selection: SelectionService,
    protected container: Container
  ) {}

  /**
   * Apply the mode to the clicked vertex and each of its partners
   */
  protected abstract applyTo(
    clickedNode: Node,
    partners: Node[],
    actionManager: ActionManager
  ): void;

  onCanvasClick(
    point: Point,
    actionManager: ActionManager,
    modifiers: ClickModifiers = {}
  ): void {
    const clickedNode = this.graph.findNodeByCoordinates(
      point.x,
      point.y,
      this.container.get<CanvasFacade>("canvas").getPixelSize()
    );
    if (!clickedNode) {
      actionManager.addAction(new ClearSelectionAction());
      return;
    }

    const partners = this.getPartners(modifiers).filter((node) => node !== clickedNode);
    if (partners.length > 0) {
      this.applyTo(clickedNode, partners, actionManager);
    } else {
      actionManager.addAction(new SelectNodesAction([clickedNode], true));
    }
  }

  /**
   * Get the vertices that a click on another vertex would be applied to
   */
  protected getPartners(modifiers: ClickModifiers): Node[] {
    const selectedNodes = this.selection.getItemsOfClass(Node);
    return modifiers.shift || selectedNodes.length === 1 ? selectedNodes : [];
  }
}
