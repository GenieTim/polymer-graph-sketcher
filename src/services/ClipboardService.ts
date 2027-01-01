import { ActionManager, AddItemsAction, DeleteNodesAction } from "../actions";
import { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { Arrow, Edge, Graph, Node, Point, Vector2d } from "../models";
import type { SelectionService } from "./SelectionService";
import { isSnappingEnabled, snapPoint } from "./SnappingService";
import type { ViewportService } from "./ViewportService";
import { isTextField } from "../utils/dom";
import { GlobalSettings } from "../utils/GlobalSettings";
import {
  clampIntoBox,
  getBoxSize,
  moveIntoBox,
  stepInsideBox,
} from "../utils/PeriodicBoundaryConditions";

/** Identifies our own data among other text on the clipboard */
const FRAGMENT_TYPE = "polymer-graph-sketcher/fragment";

/** Shares the clipboard with other tabs, without asking for the permission to read the system's */
const STORAGE_KEY = "polymer-graph-sketcher-clipboard";

/** The distance along each axis between pasted items and those they would cover, in canvas units */
const PASTE_OFFSET = 20;
const MAX_OFFSETS = 200;

/** Limits what is accepted from the clipboard */
const MAX_TEXT_LENGTH = 20_000_000;
const MAX_NUMBER = 1e6;

type NodeData = Pick<Node, "id" | "radius" | "strokeWidth" | "fillColor" | "strokeColor"> & {
  x: number;
  y: number;
};
type EdgeData = Pick<Edge, "fromId" | "toId" | "color" | "weight">;
type ArrowData = Pick<
  Arrow,
  "fromId" | "toId" | "color" | "width" | "headAtStart" | "headAtEnd"
>;

/** A part of a graph, as it is copied. The ids only connect its items with each other. */
interface GraphFragment {
  nodes: NodeData[];
  edges: EdgeData[];
  arrows: ArrowData[];
}

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Math.abs(value) <= MAX_NUMBER;
const isLength = (value: unknown): boolean => isNumber(value) && value > 0;
/** Names and functions are fine, but nothing that could have a meaning outside of a style */
const isColour = (value: unknown): boolean =>
  typeof value === "string" && /^[#\w(),.%\s/+-]{1,100}$/.test(value);

/**
 * Read a part of a graph from text, e.g. from the clipboard of the system
 *
 * @returns null if it is anything else, or not completely valid
 */
export function parseFragment(text: string): GraphFragment | null {
  if (text.length > MAX_TEXT_LENGTH || !text.includes(FRAGMENT_TYPE)) {
    return null;
  }
  try {
    const { type, nodes, edges, arrows } = JSON.parse(text);
    if (type !== FRAGMENT_TYPE || ![nodes, edges, arrows].every(Array.isArray)) {
      return null;
    }

    const ids = new Set(nodes.map((node: any) => node.id));
    const isConnection = ({ fromId, toId, color }: any) =>
      ids.has(fromId) && ids.has(toId) && fromId !== toId && isColour(color);
    const isValid =
      nodes.length > 0 &&
      ids.size === nodes.length &&
      nodes.every(
        (node: any) =>
          Number.isInteger(node.id) &&
          isNumber(node.x) &&
          isNumber(node.y) &&
          isLength(node.radius) &&
          isNumber(node.strokeWidth) &&
          node.strokeWidth >= 0 &&
          isColour(node.fillColor) &&
          isColour(node.strokeColor)
      ) &&
      edges.every((edge: any) => isConnection(edge) && isLength(edge.weight)) &&
      arrows.every(
        (arrow: any) =>
          isConnection(arrow) &&
          isLength(arrow.width) &&
          typeof arrow.headAtStart === "boolean" &&
          typeof arrow.headAtEnd === "boolean"
      );
    return isValid ? { nodes, edges, arrows } : null;
  } catch {
    return null;
  }
}

/**
 * Service for copying and pasting vertices, with the edges and arrows among them.
 *
 * What is copied is kept here, shared with other tabs, and written to the clipboard of the
 * system, such that it can also be pasted in another browser. Neither of the latter two is
 * needed for it to work.
 */
export class ClipboardService {
  /** What was copied last, as text */
  private content: string | null = null;

  /**
   * @param canEdit - Tells whether the graph may be changed at the moment
   */
  constructor(
    private container: Container,
    private canEdit: () => boolean = () => true
  ) {}

  /**
   * Support pasting with the menu of the browser, which also provides what was copied in
   * other browsers
   */
  attachEventListeners(): void {
    document.addEventListener("paste", this.handlePaste);
  }

  detachEventListeners(): void {
    document.removeEventListener("paste", this.handlePaste);
  }

  private handlePaste = (event: ClipboardEvent): void => {
    const text = event.clipboardData?.getData("text/plain");
    if (text && this.canEdit() && !isTextField(event.target) && this.pasteText(text)) {
      event.preventDefault();
    }
  };

  /** Whether any vertices are selected */
  get canCopy(): boolean {
    return this.container.get<SelectionService>("selection").getItemsOfClass(Node).length > 0;
  }

  get canPaste(): boolean {
    return this.getContent() !== null;
  }

  /**
   * Copy the selected vertices, with the edges and arrows among them
   */
  copy(): void {
    const fragment = this.getSelectedFragment();
    if (fragment.nodes.length === 0) {
      return;
    }
    this.content = JSON.stringify({ type: FRAGMENT_TYPE, ...fragment });
    try {
      localStorage.setItem(STORAGE_KEY, this.content);
    } catch (error) {
      console.warn("Could not share the copied items with other tabs:", error);
      this.clearSharedContent(); // it is outdated
    }
    this.writeToSystem(this.content);
  }

  /**
   * Copy the selected vertices, and delete them
   */
  cut(): void {
    if (this.canCopy) {
      this.copy();
      this.addAction(new DeleteNodesAction(this.getSelectedNodes()));
    }
  }

  /**
   * Paste what was copied last, in this or another tab
   */
  paste(): void {
    const content = this.getContent();
    if (content !== null) {
      this.pasteText(content);
    }
  }

  /**
   * Paste text, if it contains a part of a graph
   *
   * @returns whether it does
   */
  pasteText(text: string): boolean {
    const fragment = parseFragment(text);
    if (fragment) {
      const pointer = this.container.has("viewport")
        ? this.container.get<ViewportService>("viewport").getPointerPosition()
        : null;
      this.insert(fragment, pointer);
    }
    return fragment !== null;
  }

  /**
   * Insert a copy of the selected vertices next to them. Does not affect the clipboard.
   */
  duplicate(): void {
    const fragment = this.getSelectedFragment();
    if (fragment.nodes.length > 0) {
      this.insert(fragment, null);
    }
  }

  private getSelectedNodes(): Node[] {
    return this.container
      .get<SelectionService>("selection")
      .getEffectiveItems(this.container.get<Graph>("graph")).nodes;
  }

  private getSelectedFragment(): GraphFragment {
    const graph = this.container.get<Graph>("graph");
    const nodes = this.getSelectedNodes();
    const ids = new Set(nodes.map(({ id }) => id));
    const isAmongThem = ({ fromId, toId }: Edge | Arrow) => ids.has(fromId) && ids.has(toId);

    return {
      nodes: nodes.map(({ id, coordinates: { x, y }, ...style }) => ({
        id,
        x,
        y,
        radius: style.radius,
        strokeWidth: style.strokeWidth,
        fillColor: style.fillColor,
        strokeColor: style.strokeColor,
      })),
      edges: graph
        .getAllEdges()
        .filter(isAmongThem)
        .map(({ fromId, toId, color, weight }) => ({ fromId, toId, color, weight })),
      arrows: graph
        .getAllArrows()
        .filter(isAmongThem)
        .map(({ fromId, toId, color, width, headAtStart, headAtEnd }) => ({
          fromId,
          toId,
          color,
          width,
          headAtStart,
          headAtEnd,
        })),
    };
  }

  /** What was copied last in any tab */
  private getContent(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY) ?? this.content;
    } catch {
      return this.content;
    }
  }

  private clearSharedContent(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Then it cannot be read either
    }
  }

  /** Browsers may not support or allow this */
  private writeToSystem(text: string): void {
    try {
      navigator.clipboard?.writeText(text)?.catch(() => {});
    } catch {
      // Pasting here and in other tabs works nevertheless
    }
  }

  private addAction(action: AddItemsAction | DeleteNodesAction): void {
    this.container.get<ActionManager>("actionManager").addAction(action);
  }

  /**
   * Add a copy of a fragment to the graph
   *
   * @param centre - Where to place its centre, or null for the position it was copied from.
   *                 If there are vertices in the same places already, it is moved on.
   */
  private insert(fragment: GraphFragment, centre: Point | null): void {
    const positions = this.findFreePositions(fragment, centre);
    const nodeCounter = this.container.get<{ value: number }>("nodeCounter");
    const graph = this.container.get<Graph>("graph");

    const newIds = new Map<number, number>();
    const nodes = fragment.nodes.map((node, i) => {
      while (graph.hasNode(nodeCounter.value)) {
        nodeCounter.value += 1;
      }
      newIds.set(node.id, nodeCounter.value);
      nodeCounter.value += 1;
      return new Node(
        newIds.get(node.id)!,
        positions[i],
        node.radius,
        node.strokeWidth,
        node.fillColor,
        node.strokeColor
      );
    });
    const edges = fragment.edges.map(
      ({ fromId, toId, weight, color }, i) =>
        new Edge(newIds.get(fromId)!, newIds.get(toId)!, graph.getNrOfEdges() + i, weight, color)
    );
    const arrows = fragment.arrows.map(
      ({ fromId, toId, color, width, headAtStart, headAtEnd }, i) =>
        new Arrow(
          newIds.get(fromId)!,
          newIds.get(toId)!,
          graph.getNrOfArrows() + i,
          color,
          width,
          headAtStart,
          headAtEnd
        )
    );
    this.addAction(new AddItemsAction(nodes, edges, arrows));
  }

  /**
   * Find positions for copied vertices that do not exactly cover other ones
   */
  private findFreePositions(fragment: GraphFragment, centre: Point | null): Point[] {
    const points = fragment.nodes.map(({ x, y }) => new Point(x, y));
    const getKey = ({ x, y }: Point) => `${Math.round(x)},${Math.round(y)}`;
    const occupied = new Set(
      this.container
        .get<Graph>("graph")
        .getAllNodes()
        .map(({ coordinates }) => getKey(coordinates))
    );

    const { snapToGrid, gridSize } = GlobalSettings.instance;
    const step = snapToGrid ? gridSize : PASTE_OFFSET; // stays on the grid
    for (let n = 0; n < MAX_OFFSETS; n++) {
      const positions = this.place(points, centre, n * step);
      if (!positions.some((position) => occupied.has(getKey(position)))) {
        return positions;
      }
    }
    return this.place(points, centre, step);
  }

  /**
   * Move points together, such that they end up inside the canvas
   *
   * @param centre - Where to place their centre, or null to start from where they are
   * @param offset - The distance along each axis to move them on
   */
  private place(points: Point[], centre: Point | null, offset: number): Point[] {
    const box = getBoxSize();
    const getRange = (axis: "x" | "y") => {
      const values = points.map((point) => point[axis]);
      // (spreading many values as arguments would exceed the stack)
      return values.reduce(
        ({ min, max }, value) => ({ min: Math.min(min, value), max: Math.max(max, value) }),
        { min: Infinity, max: -Infinity }
      );
    };
    const rangeX = getRange("x");
    const rangeY = getRange("y");
    const corner = new Point(rangeX.min, rangeY.min);
    /** Where the corner can be without anything leaving the canvas */
    const room = new Vector2d(box.x - rangeX.max + rangeX.min, box.y - rangeY.max + rangeY.min);
    const middle = new Point((rangeX.min + rangeX.max) / 2, (rangeY.min + rangeY.max) / 2);
    const shift = centre
      ? new Vector2d(centre.x - middle.x, centre.y - middle.y)
      : new Vector2d(0, 0);

    const moveBy = ({ x, y }: Point) =>
      points.map((point) => {
        const moved = new Point(point.x + x, point.y + y);
        // Without periodic boundaries, this only matters if they do not fit at all
        return clampIntoBox(moveIntoBox(moved, box), box);
      });

    if (!GlobalSettings.instance.disablePBC && Math.min(room.x, room.y) < PASTE_OFFSET) {
      // Most likely something that crosses the boundaries, so the copy may do that, too
      return moveBy(new Point(shift.x + offset, shift.y + offset));
    }

    const limits = new Vector2d(Math.max(0, room.x), Math.max(0, room.y));
    const start = clampIntoBox(new Point(corner.x + shift.x, corner.y + shift.y), limits);
    const end = stepInsideBox(start, new Vector2d(offset, offset), limits);
    const displacement = new Vector2d(end.x - corner.x, end.y - corner.y);
    return moveBy(centre ? this.snap(points, middle, displacement, limits, corner) : displacement);
  }

  /**
   * Adjust the displacement of points such that the one closest to their centre snaps
   */
  private snap(
    points: Point[],
    middle: Point,
    displacement: Vector2d,
    limits: Vector2d,
    corner: Point
  ): Vector2d {
    if (!isSnappingEnabled()) {
      return displacement;
    }
    const getDistance = ({ x, y }: Point) => Math.hypot(x - middle.x, y - middle.y);
    const anchor = points.reduce((best, point) =>
      getDistance(point) < getDistance(best) ? point : best
    );
    const target = new Point(anchor.x + displacement.x, anchor.y + displacement.y);
    const { point } = snapPoint(target, this.container.get<Graph>("graph"), {
      pixelSize: this.container.get<CanvasFacade>("canvas").getPixelSize(),
    });

    const { snapToGrid, gridSize } = GlobalSettings.instance;
    const correct = (axis: "x" | "y") => {
      const correction = point[axis] - target[axis];
      const position = corner[axis] + displacement[axis] + correction;
      // Use the next line of the grid if something would leave the canvas
      const isOutside = position < 0 || position > limits[axis];
      return snapToGrid && isOutside ? correction + (position < 0 ? gridSize : -gridSize) : correction;
    };
    const snapped = new Vector2d(displacement.x + correct("x"), displacement.y + correct("y"));
    const end = new Point(corner.x + snapped.x, corner.y + snapped.y);
    const inside = clampIntoBox(end, limits);
    return new Vector2d(inside.x - corner.x, inside.y - corner.y);
  }
}
