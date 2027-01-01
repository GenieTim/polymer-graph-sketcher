import { Action } from "./Action";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that removes specific items (nodes, edges or arrows) from the current selection.
 * This action tracks the previous selection state to enable undoing the unselection.
 */
export class UnselectNodesAction implements Action {
  /**
   * Stores the complete selection state before the unselection occurs
   */
  private previousSelectedNodes: Selectable[] = selection.getSelectedItems();

  /**
   * Creates a new UnselectNodesAction.
   *
   * @param affectedNodes - The items to be removed from the current selection
   */
  constructor(private affectedNodes: Selectable[]) {
    this.affectedNodes.forEach((node) => {
      if (!this.previousSelectedNodes.includes(node)) {
        console.warn("Trying to unselect an item that is not selected");
      }
    });
  }

  /**
   * Performs the unselection by filtering out the affected nodes from the current selection.
   */
  do(): void {
    selection.setSelectedItems(
      this.previousSelectedNodes.filter(
        (item) => !this.affectedNodes.includes(item)
      )
    );
  }

  /**
   * Undoes the unselection by restoring the previous selection state.
   */
  undo(): void {
    selection.setSelectedItems(this.previousSelectedNodes);
  }
}
