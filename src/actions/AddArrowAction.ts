import { Action } from "./Action";
import { Arrow, Node, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";
import { GlobalSettings } from "../utils/GlobalSettings";

/**
 * Action that handles the addition of arrows from a source node to one or more target nodes.
 * This action creates new arrows between the specified nodes using the default
 * style at the time the action is created, and tracks the created arrows to enable undoing.
 */
export class AddArrowAction implements Action {
  /** The created arrows, reused when redoing, since later actions refer to these objects */
  private arrows: Arrow[] | null = null;
  private style = { ...GlobalSettings.instance.defaultStyle.arrow };
  private previousSelection: Selectable[] = [];

  /**
   * Creates a new AddArrowAction.
   *
   * @param fromNode - The source node from which all arrows will originate
   * @param affectedNodes - Array of target nodes to which arrows will be created from the source node
   */
  constructor(
    private fromNode: Node,
    private affectedNodes: Node[]
  ) {}

  /**
   * Performs the arrow addition by creating arrows from the source node to each target node,
   * using the captured style. If only one or zero target nodes are specified,
   * selects the source node after arrow creation.
   */
  do() {
    this.previousSelection = selection.getSelectedItems();
    if (this.arrows) {
      graph.appendArrows(this.arrows);
    } else {
      this.arrows = this.affectedNodes.map((node) => {
        const index = graph.addArrow(
          this.fromNode.id,
          node.id,
          this.style.color,
          this.style.width,
          this.style.headAtStart,
          this.style.headAtEnd
        );
        return graph.getAllArrows()[index];
      });
    }
    if (this.affectedNodes.length <= 1) {
      selection.setItem(this.fromNode);
    }
  }

  /**
   * Undoes the arrow addition by removing all arrows created by this action,
   * and restores the previous selection.
   */
  undo() {
    this.arrows?.forEach((arrow) => graph.deleteArrow(arrow));
    selection.setSelectedItems(this.previousSelection);
  }
}
