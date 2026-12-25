import { Action } from "./Action";
import { Edge, Node, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";
import { UIFacade } from "../facades/UIFacade";

/**
 * Action that handles the addition of edges from a source node to one or more target nodes.
 * This action creates new edges between the specified nodes using styling properties
 * retrieved from the UI elements, and tracks the created edges to enable undoing.
 */
export class AddEdgeAction implements Action {
  /** The created edges, reused when redoing, since later actions refer to these objects */
  private edges: Edge[] | null = null;
  private previousSelection: Selectable[] = [];

  /**
   * Creates a new AddEdgeAction.
   *
   * @param fromNode - The source node from which all edges will originate
   * @param affectedNodes - Array of target nodes to which edges will be created from the source node
   * @param uiFacade - The UI facade for accessing DOM elements
   */
  constructor(
    private fromNode: Node,
    private affectedNodes: Node[],
    private uiFacade: UIFacade
  ) {}

  /**
   * Performs the edge addition by creating edges from the source node to each target node,
   * using styling properties from the UI elements. If only one or zero target nodes are specified,
   * selects the source node after edge creation.
   */
  do() {
    this.previousSelection = selection.getSelectedItems();
    if (this.edges) {
      const index = graph.getAllEdges().length;
      graph.insertEdges(this.edges.map((item, i) => ({ item, index: index + i })));
    } else {
      this.edges = this.affectedNodes.map((node) => {
        const index = graph.addEdge(
          this.fromNode.id,
          node.id,
          this.uiFacade.getInputValue("edgeColor"),
          this.uiFacade.getInputValueAsNumber("lineWidth")
        );
        return graph.getAllEdges()[index];
      });
    }
    if (this.affectedNodes.length <= 1) {
      selection.setItem(this.fromNode);
    }
  }

  /**
   * Undoes the edge addition by removing all edges created by this action,
   * and restores the previous selection.
   */
  undo() {
    this.edges?.forEach((edge) => graph.deleteEdge(edge));
    selection.setSelectedItems(this.previousSelection);
  }
}
