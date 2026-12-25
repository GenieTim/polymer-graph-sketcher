import { Action } from "./Action";
import { Node, Edge, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that handles the deletion of edges connected to specified nodes in the graph.
 * This action removes all edges involving the specified nodes and tracks the removed edges
 * to enable undoing the deletion. It can also optionally add an additional node to the selection
 * after deletion.
 */
export class DeleteEdgesAction implements Action {
  /** Stores the edges that are removed by this action for later restoration during undo */
  private edges: Edge[] = [];
  private deletedEdges: { item: Edge; index: number }[] = [];
  private previousSelection: Selectable[] = [];

  /**
   * Creates a new DeleteEdgesAction.
   *
   * @param affectedNodes - The nodes whose connected edges will be deleted
   * @param additionalNode - An optional node to add to the selection after edge deletion.
   *                         If provided, this node is also included in the set of nodes
   *                         whose edges will be deleted.
   */
  constructor(
    affectedNodes: Node[],
    private additionalNode: Node | null
  ) {
    const nodes = additionalNode
      ? [...affectedNodes, additionalNode]
      : affectedNodes;
    this.edges = graph.getEdgesInvolvingNodes(nodes.map((node) => node.id));
  }

  /**
   * Performs the edge deletion by removing all edges connected to the specified nodes.
   * If an additional node was specified, adds it to the current selection after deletion.
   */
  do() {
    this.previousSelection = selection.getSelectedItems();
    this.deletedEdges = this.edges.map((item) => ({
      item,
      index: graph.getAllEdges().indexOf(item),
    }));
    this.edges.forEach((edge) => {
      graph.deleteEdge(edge);
    });
    if (this.additionalNode) {
      selection.addItem(this.additionalNode);
    }
  }

  /**
   * Undoes the edge deletion by restoring all previously removed edges
   * and the previous selection.
   */
  undo() {
    graph.insertEdges(this.deletedEdges);
    selection.setSelectedItems(this.previousSelection);
  }
}
