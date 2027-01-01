import { Action } from "./Action";
import { Arrow, Node, Edge, graph } from "../models";
import { Selectable, selection } from "../services/SelectionService";

/**
 * Action that handles the deletion of nodes from the graph.
 * When nodes are deleted, any edges and arrows connected to those nodes are also removed.
 * This action tracks all of them to enable undoing.
 */
export class DeleteNodesAction implements Action {
  /** The edges and arrows that are removed as a result of deleting the nodes */
  private deletedEdges: { item: Edge; index: number }[] = [];
  private deletedArrows: { item: Arrow; index: number }[] = [];
  private previousSelection: Selectable[] = [];

  /**
   * Creates a new DeleteNodesAction.
   *
   * @param affectedNodes - The nodes to be deleted from the graph
   */
  constructor(private affectedNodes: Node[]) {}

  /**
   * Performs the node deletion by:
   * 1. Collecting all edges and arrows connected to the nodes being deleted
   * 2. Removing all of them from the current selection
   * 3. Deleting the nodes from the graph
   */
  do() {
    const ids = new Set(this.affectedNodes.map((node) => node.id));
    const findConnected = <T extends Edge | Arrow>(items: T[]) =>
      items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => ids.has(item.fromId) || ids.has(item.toId));

    this.previousSelection = selection.getSelectedItems();
    this.deletedEdges = findConnected(graph.getAllEdges());
    this.deletedArrows = findConnected(graph.getAllArrows());
    this.affectedNodes.forEach((node) => graph.deleteNode(node.id));
    selection.removeItems([
      ...this.affectedNodes,
      ...this.deletedEdges.map(({ item }) => item),
      ...this.deletedArrows.map(({ item }) => item),
    ]);
  }

  /**
   * Restores the previously deleted nodes, their connected edges and arrows,
   * as well as the previous selection.
   */
  undo() {
    this.affectedNodes.forEach((node) => graph.setNode(node));
    graph.insertEdges(this.deletedEdges);
    graph.insertArrows(this.deletedArrows);
    selection.setSelectedItems(this.previousSelection);
  }
}
