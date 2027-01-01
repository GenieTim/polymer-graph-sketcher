import { Action } from "./Action";
import { Arrow, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that deletes multiple arrows from the graph, and from the selection
 */
export class DeleteArrowsAction implements Action {
  private deletedArrows: { item: Arrow; index: number }[] = [];
  private previousSelection: Selectable[] = [];

  constructor(private arrows: Arrow[]) {}

  do() {
    this.previousSelection = selection.getSelectedItems();
    // Store arrows with their indices for proper restoration
    this.deletedArrows = this.arrows
      .map((item) => ({ item, index: graph.getAllArrows().indexOf(item) }))
      .sort((a, b) => a.index - b.index);
    this.arrows.forEach((arrow) => graph.deleteArrow(arrow));
    selection.removeItems(this.arrows);
  }

  undo() {
    graph.insertArrows(this.deletedArrows);
    selection.setSelectedItems(this.previousSelection);
  }
}
