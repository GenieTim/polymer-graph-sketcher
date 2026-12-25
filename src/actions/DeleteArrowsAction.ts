import { Action } from "./Action";
import { Arrow, graph } from "../models";

/**
 * Action that deletes multiple arrows from the graph
 */
export class DeleteArrowsAction implements Action {
  private deletedArrows: { item: Arrow; index: number }[] = [];

  constructor(private arrows: Arrow[]) {}

  do() {
    // Store arrows with their indices for proper restoration
    this.deletedArrows = this.arrows
      .map((item) => ({ item, index: graph.getAllArrows().indexOf(item) }))
      .sort((a, b) => a.index - b.index);
    this.arrows.forEach((arrow) => graph.deleteArrow(arrow));
  }

  undo() {
    graph.insertArrows(this.deletedArrows);
  }
}
