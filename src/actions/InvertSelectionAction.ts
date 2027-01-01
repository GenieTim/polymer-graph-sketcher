import { Action } from "./Action";
import { graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that inverts the current selection of nodes in the graph.
 * This action toggles the selection state of all nodes, effectively selecting all previously
 * unselected nodes and unselecting all previously selected nodes. It preserves the previous
 * selection state to enable undoing.
 */
export class InvertSelectionAction implements Action {
  /**
   * Creates a new InvertSelectionAction.
   *
   * @param previousSelectedNodes - The items that were selected before this action.
   *                               Defaults to the currently selected items.
   *                               This is stored to enable undoing the selection change.
   */
  constructor(
    private previousSelectedNodes: Selectable[] = selection.getSelectedItems()
  ) {}

  hasEffect(): boolean {
    return graph.getNrOfNodes() > 0;
  }

  /**
   * Performs the invert selection action by toggling the selection state of all nodes in the graph.
   * This selects all previously unselected nodes and unselects all previously selected nodes.
   * Selected edges and arrows are unselected, too: it is the nodes that make up the selection.
   */
  do() {
    selection.setSelectedItems(graph.getAllNodes().filter((node) => !selection.hasItem(node)));
  }

  /**
   * Undoes the invert selection action by restoring the previous selection state.
   */
  undo() {
    selection.setSelectedItems(this.previousSelectedNodes);
  }
}
