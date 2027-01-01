import { Action } from "./Action";
import { graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that selects all nodes in the graph.
 * This action replaces the current selection with all nodes present in the graph,
 * while preserving the previous selection state to enable undoing.
 */
export class SelectAllNodesAction implements Action {
  /**
   * Creates a new SelectAllNodesAction.
   *
   * @param previousSelectedNodes - The items that were selected before this action.
   *                               Defaults to the currently selected items.
   *                               This is stored to enable undoing the selection change.
   */
  constructor(
    private previousSelectedNodes: Selectable[] = selection.getSelectedItems()
  ) {}

  hasEffect(): boolean {
    return !selection.hasExactly(graph.getAllNodes());
  }

  /**
   * Performs the select-all action by setting the selection to include all nodes in the graph.
   */
  do() {
    selection.setSelectedItems(graph.getAllNodes());
  }

  /**
   * Undoes the select-all action by restoring the previous selection state.
   */
  undo() {
    selection.setSelectedItems(this.previousSelectedNodes);
  }
}
