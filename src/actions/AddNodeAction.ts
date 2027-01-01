import { Action } from "./Action";
import { Node, graph } from "../models";
import { Point } from "../models";
import { Selectable, selection } from "../services/SelectionService";
import { GlobalSettings } from "../utils/GlobalSettings";

/**
 * Action that handles the addition of a single node to the graph.
 * This action creates a new node at the specified position with the default style
 * at the time the action is created, and selects the newly created node.
 */
export class AddNodeAction implements Action {
  /** The created node, reused when redoing, since later actions refer to this object */
  private node: Node | null = null;
  private previousSelection: Selectable[] = [];
  private style = { ...GlobalSettings.instance.defaultStyle.vertex };

  /**
   * Creates a new AddNodeAction.
   *
   * @param nodeId - The unique identifier for the new node
   * @param position - The coordinates where the node should be placed
   */
  constructor(
    private nodeId: number,
    private position: Point
  ) {}

  /**
   * Performs the node addition by:
   * 1. Creating a new node with the specified ID, position and style
   * 2. Adding the node to the graph
   * 3. Selecting the newly created node
   */
  do() {
    this.node ??= new Node(
      this.nodeId,
      this.position,
      this.style.radius,
      this.style.strokeWidth,
      this.style.fillColor,
      this.style.strokeColor
    );
    graph.setNode(this.node);
    this.previousSelection = selection.getSelectedItems();
    selection.setItem(this.node);
  }

  /**
   * Undoes the node addition by removing the node from the graph
   * and restoring the previous selection.
   */
  undo() {
    graph.deleteNode(this.nodeId);
    selection.setSelectedItems(this.previousSelection);
  }
}
