import { Action } from "./Action";
import { Edge, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that deletes multiple edges from the graph, and from the selection
 */
export class DeleteEdgesAction implements Action {
  private deletedEdges: { item: Edge; index: number }[] = [];
  private previousSelection: Selectable[] = [];

  constructor(private edges: Edge[]) {}

  do() {
    this.previousSelection = selection.getSelectedItems();
    // Store edges with their indices for proper restoration
    this.deletedEdges = this.edges
      .map((item) => ({ item, index: graph.getAllEdges().indexOf(item) }))
      .sort((a, b) => a.index - b.index);
    this.edges.forEach((edge) => graph.deleteEdge(edge));
    selection.removeItems(this.edges);
  }

  undo() {
    graph.insertEdges(this.deletedEdges);
    selection.setSelectedItems(this.previousSelection);
  }
}
