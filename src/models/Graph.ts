import { Point } from "./Point";
import { Node } from "./Node";
import { Edge } from "./Edge";
import { Arrow } from "./Arrow";
import { Drawable } from "../rendering/Drawable";
import { Circle } from "../rendering/Circle";
import { Line } from "../rendering/Line";
import { ArrowLine } from "../rendering/ArrowLine";
import { GlobalSettings } from "../utils/GlobalSettings";

/** Distance by which an arrow is moved to the side if there is an edge between the same nodes */
const ARROW_EDGE_OFFSET = 10;

/** Minimum distance within which a node is found by its coordinates */
const MIN_NODE_HIT_RADIUS = 5;

/**
 * The complete state of a graph at some point in time.
 * References the original objects, so that they keep their identity when restored.
 */
export interface GraphSnapshot {
  nodes: { ref: Node; state: Node }[];
  edges: { ref: Edge; state: Edge }[];
  arrows: { ref: Arrow; state: Arrow }[];
  zigzagSpacing: number;
  zigzagLength: number;
  zigzagEndLengths: number;
}

/**
 * Get the offset for an arrow running in parallel to an edge
 */
export function getArrowEdgeOffset(): number {
  return ARROW_EDGE_OFFSET * GlobalSettings.instance.exportScaleFactor;
}

/**
 * Get the radius of the visible outer edge of a node.
 * The stroke is centered on the node's radius.
 */
export function getVisibleNodeRadius(node: Node): number {
  return node.radius + node.strokeWidth / 2;
}

/**
 * A class representing a graph with nodes and edges.
 */
export class Graph {
  private nodes: { [key: string]: Node };
  private edges: Edge[];
  private arrows: Arrow[];
  private scalingFactor: Point;
  public zigzagSpacing: number = 4;
  public zigzagLength: number = 3;
  public zigzagEndLengths: number = 1.5;
  private maxNodeId = 0;

  constructor() {
    this.nodes = {};
    this.edges = [];
    this.arrows = [];
    this.scalingFactor = new Point(1, 1);
  }

  clear(): void {
    this.nodes = {};
    this.edges = [];
    this.arrows = [];
  }

  setNode(node: Node): void {
    this.nodes[node.id] = node;
    this.maxNodeId = Math.max(this.maxNodeId, node.id);
  }

  addEdge(
    fromId: number,
    toId: number,
    color: string = "#000",
    weight: number = 1
  ): number {
    if (!(fromId in this.nodes) || !(toId in this.nodes)) {
      throw new Error("One or both nodes do not exist in the graph.");
    }

    this.edges.push(new Edge(fromId, toId, this.edges.length, weight, color));
    return this.edges.length - 1;
  }

  getNode(id: number): Node {
    // throw error if node does not exist
    if (!(id in this.nodes)) {
      throw new Error(`Node with id "${id}" does not exist.`);
    }
    return this.nodes[id];
  }

  hasNode(id: number): boolean {
    return id in this.nodes;
  }

  getNrOfNodes(): number {
    return Object.keys(this.nodes).length;
  }

  getNrOfEdges() {
    return this.edges.length;
  }

  getAllNodeIds(): number[] {
    return Object.values(this.nodes).map((node) => node.id);
  }
  getNextNodeId(): number {
    return this.maxNodeId + 1;
  }

  getAllNodes(): Node[] {
    return Object.values(this.nodes);
  }

  getAllEdges(): Edge[] {
    return this.edges;
  }

  getAllArrows(): Arrow[] {
    return this.arrows;
  }

  getNrOfArrows(): number {
    return this.arrows.length;
  }

  addArrow(
    fromId: number,
    toId: number,
    color: string = "#000",
    width: number = 2,
    headAtStart: boolean = false,
    headAtEnd: boolean = true
  ): number {
    if (!(fromId in this.nodes) || !(toId in this.nodes)) {
      throw new Error("One or both nodes do not exist in the graph.");
    }

    this.arrows.push(
      new Arrow(fromId, toId, this.arrows.length, color, width, headAtStart, headAtEnd)
    );
    return this.arrows.length - 1;
  }

  getArrowsInvolvingNode(id: number): Arrow[] {
    return this.arrows.filter((arrow) => arrow.fromId === id || arrow.toId === id);
  }

  getArrowsInvolvingNodes(ids: number[]): Arrow[] {
    return this.arrows.filter(
      (arrow) => ids.includes(arrow.fromId) && ids.includes(arrow.toId)
    );
  }

  getArrowsWithBothEndsInNodes(nodeIds: number[]): Arrow[] {
    return this.arrows.filter(
      (arrow) => nodeIds.includes(arrow.fromId) && nodeIds.includes(arrow.toId)
    );
  }

  deleteArrow(arrowId: number | Arrow): Arrow {
    if (arrowId instanceof Arrow) {
      arrowId = this.arrows.indexOf(arrowId);
    }
    if (arrowId < 0 || arrowId >= this.arrows.length) {
      throw new Error(
        "Invalid arrow ID " +
          arrowId +
          ". Arrow ID must be between 0 and " +
          (this.arrows.length - 1) +
          "."
      );
    }

    const arrow = this.arrows[arrowId];
    this.arrows.splice(arrowId, 1);
    return arrow;
  }

  /**
   * Check if an edge exists between two nodes
   */
  hasEdgeBetween(fromId: number, toId: number): boolean {
    return this.edges.some(
      (edge) =>
        (edge.fromId === fromId && edge.toId === toId) ||
        (edge.fromId === toId && edge.toId === fromId)
    );
  }

  getNodesConnectedToNode(id: number): Node[] {
    return this.getEdgesInvolvingNode(id).map(
      (edge) => this.nodes[edge.fromId === id ? edge.toId : edge.fromId]
    );
  }

  /**
   * Follow all edges that start from the given node, and return all connected nodes.
   * Continue until no more unvisited edges are found.
   *
   * @param mainNode the node to find connected nodes from
   */
  deepConnectedTo(mainNode: Node) {
    const visited = new Set<number>();
    const result: Node[] = [];
    const queue: number[] = [mainNode.id];

    while (queue.length > 0) {
      const currentId = queue.shift()!;

      if (visited.has(currentId)) continue;

      visited.add(currentId);
      result.push(this.getNode(currentId));

      const connectedNodes = this.getEdgesInvolvingNode(currentId)
        .map((edge) => edge.getOtherNodeId(currentId))
        .filter((id) => !visited.has(id));

      queue.push(...connectedNodes);
    }

    return result;
  }

  getEdgesInvolvingNode(id: number): Edge[] {
    return this.edges.filter((edge) => edge.fromId === id || edge.toId === id);
  }

  getEdgesInvolvingNodes(ids: number[]): Edge[] {
    return this.edges.filter(
      (edge) => ids.includes(edge.fromId) && ids.includes(edge.toId)
    );
  }

  cleanupEdges(): void {
    this.edges = this.edges.filter((edge) => edge.fromId !== edge.toId);
    this.arrows = this.arrows.filter((arrow) => arrow.fromId !== arrow.toId);
  }

  removeDuplicateEdges(): void {
    const seen = new Set();
    this.edges = this.edges.filter((edge) => {
      const combinedId = `${Math.min(edge.fromId, edge.toId)}-${Math.max(
        edge.fromId,
        edge.toId
      )}`;
      if (seen.has(combinedId)) {
        return false;
      }
      seen.add(combinedId);
      return true;
    });
  }

  getEdgesWithBothEndsInNodes(nodeIds: number[]): Edge[] {
    return this.edges.filter(
      (edge) => nodeIds.includes(edge.fromId) && nodeIds.includes(edge.toId)
    );
  }

  fromJSON(json: any): void {
    this.nodes = {};
    this.edges = [];
    this.arrows = [];

    for (const [, node] of Object.entries(json.nodes)) {
      this.setNode(
        new Node(
          (node as any).id,
          (node as any).coordinates,
          (node as any).radius,
          (node as any).strokeWidth,
          (node as any).fillColor,
          (node as any).strokeColor
        )
      );
    }

    for (const edge of json.edges) {
      this.addEdge(edge.fromId, edge.toId, edge.color, edge.weight);
    }

    if (json.arrows) {
      for (const arrow of json.arrows) {
        this.addArrow(
          arrow.fromId,
          arrow.toId,
          arrow.color,
          arrow.width,
          arrow.headAtStart,
          arrow.headAtEnd
        );
      }
    }

    if ("scalingFactor" in json) {
      this.scalingFactor = new Point(
        json.scalingFactor.x,
        json.scalingFactor.y
      );
    }

    if ("zigzagSpacing" in json) {
      this.zigzagSpacing = json.zigzagSpacing;
    }
    if ("zigzagLength" in json) {
      this.zigzagLength = json.zigzagLength;
    }
    if ("zigzagEndLengths" in json) {
      this.zigzagEndLengths = json.zigzagEndLengths;
    }

    this.cleanupEdges();
  }

  /**
   * Transforms the graph into a list of drawable objects (objects with a `draw(ctx)` method)
   * for rendering.
   *
   * @returns {Array} An array of drawable objects,
   * where each object represents a node or an edge.
   *
   * @throws {Error} Throws an error if a node referenced by an edge
   * does not exist in the graph.
   */
  toDrawables(): Drawable[] {
    const drawables: Drawable[] = [];
    const scalingFactor1D = Math.max(
      this.scalingFactor.x,
      this.scalingFactor.y
    );

    // first the edges to hide them behind the nodes
    for (const edge of this.edges) {
      const fromNode = this.getNode(edge.fromId);
      const toNode = this.getNode(edge.toId);
      if (fromNode && toNode) {
        const scaledCoordinatesFrom = new Point(
          fromNode.coordinates.x * this.scalingFactor.x,
          fromNode.coordinates.y * this.scalingFactor.y
        );
        const scaledCoordinatesTo = new Point(
          toNode.coordinates.x * this.scalingFactor.x,
          toNode.coordinates.y * this.scalingFactor.y
        );

        drawables.push(
          new Line(
            scaledCoordinatesFrom,
            scaledCoordinatesTo,
            true,
            edge.color,
            edge.weight * scalingFactor1D,
            this.zigzagSpacing * scalingFactor1D,
            this.zigzagLength * scalingFactor1D,
            this.zigzagEndLengths * scalingFactor1D
          )
        );
      } else {
        throw new Error(
          `Node with id ${edge.fromId} or ${edge.toId} does not exist in the graph.`
        );
      }
    }

    // then the arrows (after edges but before nodes)
    for (const arrow of this.arrows) {
      const fromNode = this.getNode(arrow.fromId);
      const toNode = this.getNode(arrow.toId);
      if (fromNode && toNode) {
        const scaledCoordinatesFrom = new Point(
          fromNode.coordinates.x * this.scalingFactor.x,
          fromNode.coordinates.y * this.scalingFactor.y
        );
        const scaledCoordinatesTo = new Point(
          toNode.coordinates.x * this.scalingFactor.x,
          toNode.coordinates.y * this.scalingFactor.y
        );

        // Check if an edge exists between the same nodes
        const hasEdge = this.hasEdgeBetween(arrow.fromId, arrow.toId);
        const offset = hasEdge ? getArrowEdgeOffset() : 0;

        drawables.push(
          new ArrowLine(
            scaledCoordinatesFrom,
            scaledCoordinatesTo,
            arrow.color,
            arrow.width * scalingFactor1D,
            arrow.headAtStart,
            arrow.headAtEnd,
            offset,
            getVisibleNodeRadius(fromNode) * scalingFactor1D,
            getVisibleNodeRadius(toNode) * scalingFactor1D
          )
        );
      } else {
        throw new Error(
          `Node with id ${arrow.fromId} or ${arrow.toId} does not exist in the graph.`
        );
      }
    }

    // then the nodes
    for (const node of Object.values(this.nodes)) {
      const scaledCoordinates = new Point(
        node.coordinates.x * this.scalingFactor.x,
        node.coordinates.y * this.scalingFactor.y
      );
      drawables.push(
        new Circle(
          scaledCoordinates,
          node.radius * scalingFactor1D,
          node.strokeWidth * scalingFactor1D,
          node.fillColor,
          node.strokeColor
        )
      );
    }

    return drawables;
  }

  /**
   * Finds a node in the graph based on given coordinates.
   *
   * @param {number} x - The x-coordinate to search for.
   * @param {number} y - The y-coordinate to search for.
   * @returns {Node[]} The nodes found at the given coordinates, or an empty array if the coordinates are neither on a node nor within 5 units of its center.
   */
  findNodesByCoordinates(x: number, y: number): Node[] {
    let results: Node[] = [];
    for (const [, node] of Object.entries(this.nodes)) {
      const distance = Math.sqrt(
        Math.pow(node.coordinates.x - x, 2) +
          Math.pow(node.coordinates.y - y, 2)
      );

      if (distance <= Math.max(MIN_NODE_HIT_RADIUS, node.radius)) {
        results.push(node);
      }
    }

    return results;
  }

  /**
   * Finds the node that is visible at the given coordinates, i.e., the one drawn last.
   * Nodes that are only close to the coordinates are used if there is none.
   */
  findNodeByCoordinates(x: number, y: number): Node | null {
    const nodes = this.findNodesByCoordinates(x, y).reverse();
    const visible = nodes.find(
      (node) =>
        Math.hypot(node.coordinates.x - x, node.coordinates.y - y) <= node.radius
    );
    return visible ?? nodes[0] ?? null;
  }

  /**
   * Deletes a node from the graph and removes all edges connected to it.
   *
   * @param {number} id - The unique identifier of the node to be deleted.
   * @throws {Error} Throws an error if the node with the given id does not exist in the graph.
   */
  deleteNode(id: number): void {
    const node = this.getNode(id);

    if (!node) {
      throw new Error("The node does not exist in the graph.");
    }

    delete this.nodes[id];

    for (let i = 0; i < this.edges.length; i++) {
      if (this.edges[i].fromId === id || this.edges[i].toId === id) {
        this.edges.splice(i, 1);
        i--;
      }
    }

    for (let i = 0; i < this.arrows.length; i++) {
      if (this.arrows[i].fromId === id || this.arrows[i].toId === id) {
        this.arrows.splice(i, 1);
        i--;
      }
    }
  }

  /**
   * Deletes an edge from the graph.
   *
   * @param edgeId - The identifier of the edge to be deleted. Can be either:
   *                 - A number representing the index of the edge in the edges array.
   *                 - An Edge object to be removed from the graph.
   *
   * @returns The deleted Edge object.
   *
   * @throws {Error} If the provided edgeId is invalid (out of bounds of the edges array).
   */
  deleteEdge(edgeId: number | Edge): Edge {
    if (edgeId instanceof Edge) {
      edgeId = this.edges.indexOf(edgeId);
    }
    if (edgeId < 0 || edgeId >= this.edges.length) {
      throw new Error(
        "Invalid edge ID " +
          edgeId +
          ". Edge ID must be between 0 and " +
          (this.edges.length - 1) +
          "."
      );
    }

    const edge = this.edges[edgeId];
    this.edges.splice(edgeId, 1);
    return edge;
  }

  /**
   * (Re-)insert existing edges, e.g. to undo their deletion
   *
   * @param edges - The edges with the index to insert them at, sorted by index.
   */
  insertEdges(edges: { item: Edge; index: number }[]): void {
    edges.forEach(({ item, index }) => this.edges.splice(index, 0, item));
  }

  /**
   * (Re-)insert existing arrows, e.g. to undo their deletion
   *
   * @param arrows - The arrows with the index to insert them at, sorted by index.
   */
  insertArrows(arrows: { item: Arrow; index: number }[]): void {
    arrows.forEach(({ item, index }) => this.arrows.splice(index, 0, item));
  }

  /**
   * Capture the current state, to be restored with `restoreSnapshot()`
   */
  createSnapshot(): GraphSnapshot {
    const capture = <T extends object>(ref: T) => ({
      ref,
      state: { ...ref } as T,
    });
    return {
      nodes: this.getAllNodes().map((node) => {
        const captured = capture(node);
        captured.state.coordinates = new Point(
          node.coordinates.x,
          node.coordinates.y
        );
        return captured;
      }),
      edges: this.edges.map(capture),
      arrows: this.arrows.map(capture),
      zigzagSpacing: this.zigzagSpacing,
      zigzagLength: this.zigzagLength,
      zigzagEndLengths: this.zigzagEndLengths,
    };
  }

  /**
   * Go back to a state captured with `createSnapshot()`
   */
  restoreSnapshot(snapshot: GraphSnapshot): void {
    this.clear();
    snapshot.nodes.forEach(({ ref, state }) => {
      Object.assign(ref, state);
      ref.coordinates = new Point(state.coordinates.x, state.coordinates.y);
      this.setNode(ref);
    });
    this.edges = snapshot.edges.map(({ ref, state }) => Object.assign(ref, state));
    this.arrows = snapshot.arrows.map(({ ref, state }) => Object.assign(ref, state));
    this.zigzagSpacing = snapshot.zigzagSpacing;
    this.zigzagLength = snapshot.zigzagLength;
    this.zigzagEndLengths = snapshot.zigzagEndLengths;
  }
}

export const graph = new Graph();
