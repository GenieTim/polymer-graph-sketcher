import { Action } from "./Action";
import { Arrow, Edge, Node, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that adds existing items, e.g. pasted ones, to the graph, and selects the nodes.
 * The edges and arrows must only connect nodes that are added, too.
 */
export class AddItemsAction implements Action {
  private previousSelection: Selectable[] = [];

  constructor(
    private nodes: Node[],
    private edges: Edge[],
    private arrows: Arrow[]
  ) {}

  hasEffect(): boolean {
    return this.nodes.length > 0;
  }

  do() {
    this.previousSelection = selection.getSelectedItems();
    this.nodes.forEach((node) => graph.setNode(node));
    graph.appendEdges(this.edges);
    graph.appendArrows(this.arrows);
    selection.setSelectedItems(this.nodes);
  }

  undo() {
    // Their edges and arrows go with them
    this.nodes.forEach((node) => graph.deleteNode(node.id));
    selection.setSelectedItems(this.previousSelection);
  }
}
