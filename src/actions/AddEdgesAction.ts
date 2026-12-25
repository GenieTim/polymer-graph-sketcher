import { Action } from "./Action";
import { Edge, graph } from "../models";
import { UIFacade } from "../facades/UIFacade";

/**
 * Action that handles the addition of multiple edges to the graph.
 * This action creates new edges between specified node pairs, using styling properties
 * retrieved from the UI elements, and tracks the created edges to enable undoing.
 */
export class AddEdgesAction implements Action {
  /** The created edges, reused when redoing, since later actions refer to these objects */
  private edges: Edge[] | null = null;

  /**
   * Creates a new AddEdgesAction.
   *
   * @param edgesFrom - Array of node IDs representing the source nodes of the edges
   * @param edgesTo - Array of node IDs representing the target nodes of the edges
   * @param uiFacade - The UI facade for accessing DOM elements
   * @throws Error if the edgesFrom and edgesTo arrays have different lengths
   */
  constructor(
    private edgesFrom: number[],
    private edgesTo: number[],
    private uiFacade: UIFacade
  ) {
    if (edgesFrom.length !== edgesTo.length) {
      throw new Error("edgesFrom and edgesTo must have the same length");
    }
  }

  /**
   * Performs the edge addition by creating edges between each pair of nodes
   * specified in the edgesFrom and edgesTo arrays, using styling properties
   * from the UI elements.
   */
  do() {
    if (this.edges) {
      const index = graph.getAllEdges().length;
      graph.insertEdges(this.edges.map((item, i) => ({ item, index: index + i })));
      return;
    }
    this.edges = this.edgesFrom.map((fromId, i) => {
      const index = graph.addEdge(
        fromId,
        this.edgesTo[i],
        this.uiFacade.getInputValue("edgeColor"),
        this.uiFacade.getInputValueAsNumber("lineWidth")
      );
      return graph.getAllEdges()[index];
    });
  }

  /**
   * Undoes the edge addition by removing all edges created by this action.
   */
  undo() {
    this.edges?.forEach((edge) => graph.deleteEdge(edge));
  }
}
