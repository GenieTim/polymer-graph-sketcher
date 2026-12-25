import { Action } from "./Action";
import { Node, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that handles the addition of multiple nodes to the graph.
 * This action creates new nodes with the specified properties and selects them after creation.
 */
export class AddNodesAction implements Action {
  private previousSelection: Selectable[] = [];

  /**
   * Creates a new AddNodesAction.
   *
   * @param nodes - An array of Node objects to be added to the graph
   */
  constructor(private nodes: Node[]) {}

  /**
   * Performs the node addition by:
   * 1. Adding the provided nodes to the graph
   * 2. Selecting all of them
   */
  do() {
    this.nodes.forEach((node) => {
      graph.setNode(node);
    });
    this.previousSelection = selection.getSelectedItems();
    selection.setSelectedItems(this.nodes);
  }

  /**
   * Undoes the node addition by removing all added nodes from the graph
   * and restoring the previous selection.
   */
  undo() {
    this.nodes.forEach((node) => {
      graph.deleteNode(node.id);
    });
    selection.setSelectedItems(this.previousSelection);
  }
}
