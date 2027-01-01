import { Point } from "./Point";
import { Node } from "./Node";
import { Edge } from "./Edge";
import { Arrow } from "./Arrow";
import { Drawable } from "../rendering/Drawable";
import { Circle } from "../rendering/Circle";
import { Line } from "../rendering/Line";
import { ArrowLine } from "../rendering/ArrowLine";
import { Colour } from "../utils/Colour";
import { GlobalSettings } from "../utils/GlobalSettings";
import { getDistanceToSegment } from "../utils/geometry";

/** Distance by which an arrow is moved to the side if there is an edge between the same nodes */
const ARROW_EDGE_OFFSET = 10;

/** Distance within which items are found by their coordinates, in pixels on the screen */
const MIN_HIT_DISTANCE = 5;

/** The shape of bonds, in canvas units */
const DEFAULT_BOND_SHAPE = { zigzagSpacing: 4, zigzagLength: 3, zigzagEndLengths: 1.5 };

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

/** Identifies the two nodes that an edge or arrow connects, regardless of its direction */
function getPairKey({ fromId, toId }: Edge | Arrow): string {
  return `${Math.min(fromId, toId)}-${Math.max(fromId, toId)}`;
}

/**
 * A class representing a graph with nodes and edges.
 */
export class Graph {
  private nodes: { [key: string]: Node };
  private edges: Edge[];
  private arrows: Arrow[];
  private scalingFactor: Point;
  public zigzagSpacing: number = DEFAULT_BOND_SHAPE.zigzagSpacing;
  public zigzagLength: number = DEFAULT_BOND_SHAPE.zigzagLength;
  public zigzagEndLengths: number = DEFAULT_BOND_SHAPE.zigzagEndLengths;
  private maxNodeId = 0;

  constructor() {
    this.nodes = {};
    this.edges = [];
    this.arrows = [];
    this.scalingFactor = new Point(1, 1);
  }

  /**
   * Remove everything, and go back to the default shape of bonds
   */
  clear(): void {
    this.nodes = {};
    this.edges = [];
    this.arrows = [];
    Object.assign(this, DEFAULT_BOND_SHAPE);
  }

  setNode(node: Node): void {
    this.nodes[node.id] = node;
    this.maxNodeId = Math.max(this.maxNodeId, node.id);
  }

  addEdge(
    fromId: number,
    toId: number,
    color: string = "#000000",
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
    color: string = "#000000",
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

  cleanupEdges(): void {
    this.edges = this.edges.filter((edge) => edge.fromId !== edge.toId);
    this.arrows = this.arrows.filter((arrow) => arrow.fromId !== arrow.toId);
  }

  removeDuplicateEdges(): void {
    const seen = new Set();
    this.edges = this.edges.filter((edge) => {
      const combinedId = getPairKey(edge);
      if (seen.has(combinedId)) {
        return false;
      }
      seen.add(combinedId);
      return true;
    });
  }

  fromJSON(json: any): void {
    this.clear();

    for (const [, node] of Object.entries(json.nodes)) {
      this.setNode(
        new Node(
          (node as any).id,
          (node as any).coordinates,
          (node as any).radius,
          (node as any).strokeWidth,
          Colour.normalise((node as any).fillColor),
          Colour.normalise((node as any).strokeColor)
        )
      );
    }

    for (const edge of json.edges) {
      this.addEdge(edge.fromId, edge.toId, Colour.normalise(edge.color), edge.weight);
    }

    if (json.arrows) {
      for (const arrow of json.arrows) {
        this.addArrow(
          arrow.fromId,
          arrow.toId,
          Colour.normalise(arrow.color),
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

  private getScalingFactor1D(): number {
    return Math.max(this.scalingFactor.x, this.scalingFactor.y);
  }

  private getScaledCoordinates({ coordinates }: Node): Point {
    return new Point(coordinates.x * this.scalingFactor.x, coordinates.y * this.scalingFactor.y);
  }

  /**
   * Create the drawable of an edge
   */
  private createEdgeLine(edge: Edge): Line {
    const scalingFactor1D = this.getScalingFactor1D();
    return new Line(
      this.getScaledCoordinates(this.getNode(edge.fromId)),
      this.getScaledCoordinates(this.getNode(edge.toId)),
      true,
      edge.color,
      edge.weight * scalingFactor1D,
      this.zigzagSpacing * scalingFactor1D,
      this.zigzagLength * scalingFactor1D,
      this.zigzagEndLengths * scalingFactor1D
    );
  }

  /**
   * Create the drawables of all arrows. Looks up the edges next to them only once, as
   * searching all edges for each arrow is slow.
   */
  private createArrowLines(): ArrowLine[] {
    const connectedPairs = new Set(this.arrows.length > 0 ? this.edges.map(getPairKey) : []);
    return this.arrows.map((arrow) =>
      this.createArrowLine(arrow, connectedPairs.has(getPairKey(arrow)))
    );
  }

  /**
   * Create the drawable of an arrow
   */
  private createArrowLine(
    arrow: Arrow,
    isNextToEdge: boolean = this.hasEdgeBetween(arrow.fromId, arrow.toId)
  ): ArrowLine {
    const scalingFactor1D = this.getScalingFactor1D();
    const fromNode = this.getNode(arrow.fromId);
    const toNode = this.getNode(arrow.toId);
    return new ArrowLine(
      this.getScaledCoordinates(fromNode),
      this.getScaledCoordinates(toNode),
      arrow.color,
      arrow.width * scalingFactor1D,
      arrow.headAtStart,
      arrow.headAtEnd,
      isNextToEdge ? getArrowEdgeOffset() : 0,
      getVisibleNodeRadius(fromNode) * scalingFactor1D,
      getVisibleNodeRadius(toNode) * scalingFactor1D
    );
  }

  /**
   * Get the drawable of an edge or arrow, which tells where it is visible
   */
  createConnectionLine(item: Edge | Arrow): Line | ArrowLine {
    return item instanceof Edge ? this.createEdgeLine(item) : this.createArrowLine(item);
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
    return [...this.createConnectionDrawables(), ...this.createNodeDrawables()];
  }

  /** The edges, and the arrows above them. Both are drawn first, to hide them behind the nodes. */
  createConnectionDrawables(): Drawable[] {
    return [...this.edges.map((edge) => this.createEdgeLine(edge)), ...this.createArrowLines()];
  }

  createNodeDrawables(): Drawable[] {
    const scalingFactor1D = this.getScalingFactor1D();
    return this.getAllNodes().map(
      (node) =>
        new Circle(
          this.getScaledCoordinates(node),
          node.radius * scalingFactor1D,
          node.strokeWidth * scalingFactor1D,
          node.fillColor,
          node.strokeColor
        )
    );
  }

  /**
   * Finds nodes in the graph based on given coordinates.
   *
   * @param x - The x-coordinate to search for.
   * @param y - The y-coordinate to search for.
   * @param pixelSize - The size of a pixel on the screen, in canvas units: small nodes are
   *                    also found a few pixels next to them.
   * @returns The nodes at the given coordinates
   */
  findNodesByCoordinates(x: number, y: number, pixelSize: number = 1): Node[] {
    return this.getAllNodes().filter(
      ({ coordinates, radius }) =>
        Math.hypot(coordinates.x - x, coordinates.y - y) <=
        Math.max(MIN_HIT_DISTANCE * pixelSize, radius)
    );
  }

  /**
   * Finds the node that is visible at the given coordinates, i.e., the one drawn last.
   * Nodes that are only close to the coordinates are used if there is none.
   */
  findNodeByCoordinates(x: number, y: number, pixelSize: number = 1): Node | null {
    const nodes = this.findNodesByCoordinates(x, y, pixelSize).reverse();
    const visible = nodes.find(
      (node) =>
        Math.hypot(node.coordinates.x - x, node.coordinates.y - y) <= node.radius
    );
    return visible ?? nodes[0] ?? null;
  }

  /**
   * Finds the edges and arrows at the given coordinates, where they are actually drawn.
   * Those that are only within a few pixels are found, too.
   *
   * @param pixelSize - The size of a pixel on the screen, in canvas units
   * @returns The closest one first. Of several that are visible there, the one on top
   *          is first, so that arrows come before edges.
   */
  findConnectionsByCoordinates(x: number, y: number, pixelSize: number = 1): (Arrow | Edge)[] {
    const point = new Point(x, y);
    const tolerance = MIN_HIT_DISTANCE * pixelSize;
    const hits: { item: Arrow | Edge; gap: number }[] = [];
    const test = (item: Arrow | Edge, line: Line | ArrowLine) => {
      const distance = Math.min(
        ...line.getDrawnSegments().map(([from, to]) => getDistanceToSegment(point, from, to))
      );
      if (distance <= Math.max(tolerance, line.visibleHalfWidth)) {
        hits.push({ item, gap: Math.max(0, distance - line.visibleHalfWidth) });
      }
    };

    this.edges.forEach((edge) => test(edge, this.createEdgeLine(edge)));
    this.createArrowLines().forEach((line, i) => test(this.arrows[i], line));
    // In reverse, as the last one is drawn on top (sorting keeps the order of equal ones)
    return hits
      .reverse()
      .sort((a, b) => a.gap - b.gap)
      .map(({ item }) => item);
  }

  /**
   * Finds what a click at the given coordinates is meant for: the node there, else the
   * arrow or edge
   */
  findItemByCoordinates(x: number, y: number, pixelSize: number = 1): Node | Arrow | Edge | null {
    return (
      this.findNodeByCoordinates(x, y, pixelSize) ??
      this.findConnectionsByCoordinates(x, y, pixelSize)[0] ??
      null
    );
  }

  /**
   * Whether an item is part of the graph, and not e.g. deleted
   */
  hasItem(item: unknown): boolean {
    if (item instanceof Node) {
      return this.nodes[item.id] === item;
    }
    return item instanceof Edge
      ? this.edges.includes(item)
      : item instanceof Arrow && this.arrows.includes(item);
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

  /** Add existing edges on top of all others, e.g. to redo their creation */
  appendEdges(edges: Edge[]): void {
    edges.forEach((edge) => this.edges.push(edge));
  }

  /** Add existing arrows on top of all others, e.g. to redo their creation */
  appendArrows(arrows: Arrow[]): void {
    arrows.forEach((arrow) => this.arrows.push(arrow));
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
