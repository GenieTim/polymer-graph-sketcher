import { Node, Point, type Graph } from "../models";
import { LineSegments, type Drawable } from "../rendering";
import { GlobalSettings } from "../utils/GlobalSettings";

/** The settings for snapping. They belong to the browser, not to a drawing. */
type SnapSettings = Pick<GlobalSettings, "snapToGrid" | "gridSize" | "snapToVertices">;

const STORAGE_KEY = "polymer-graph-sketcher-snapping";

/** Up to which distance vertices are aligned with others, in pixels on the screen */
const ALIGNMENT_DISTANCE = 6;
/** A denser grid is hard to see: then, only some of its lines are drawn. In pixels on the screen. */
const MIN_GRID_LINE_DISTANCE = 8;

const GRID_COLOUR = "rgba(128, 128, 128, 0.25)";
const GUIDE_COLOUR = "#d6336c";

/** Where something is placed after snapping */
export interface SnapResult {
  point: Point;
  /** Lines to the vertices that the point was aligned with */
  guides: [Point, Point][];
}

export interface SnapOptions {
  /** The size of a pixel on the screen, in canvas units */
  pixelSize: number;
  /** Vertices not to align with, e.g. as they move, too */
  excluded?: Node[];
  /** Whether snapping is switched off at the moment, by holding Alt */
  disabled?: boolean;
}

/**
 * Change the settings for snapping, and remember them for the next session
 */
export function updateSnapSettings(changes: Partial<SnapSettings>): void {
  const settings = GlobalSettings.instance;
  applySnapSettings(changes);
  const { snapToGrid, gridSize, snapToVertices } = settings;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ snapToGrid, gridSize, snapToVertices }));
  } catch (error) {
    console.warn("Could not save the settings for snapping:", error);
  }
}

/**
 * Go back to the settings for snapping of the last session
 */
export function loadSnapSettings(): void {
  try {
    applySnapSettings(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {});
  } catch (error) {
    console.warn("Could not load the settings for snapping:", error);
  }
}

/** Apply those settings that are valid */
function applySnapSettings({ snapToGrid, gridSize, snapToVertices }: Partial<SnapSettings>): void {
  const settings = GlobalSettings.instance;
  if (typeof snapToGrid === "boolean") {
    settings.snapToGrid = snapToGrid;
  }
  if (typeof snapToVertices === "boolean") {
    settings.snapToVertices = snapToVertices;
  }
  if (typeof gridSize === "number" && Number.isFinite(gridSize) && gridSize >= 1) {
    settings.gridSize = gridSize;
  }
}

export function isSnappingEnabled(): boolean {
  const { snapToGrid, snapToVertices } = GlobalSettings.instance;
  return snapToGrid || snapToVertices;
}

/**
 * Find where to place a vertex that the user places at a point. For each axis, other
 * vertices close by are preferred to the grid.
 */
export function snapPoint(
  point: Point,
  graph: Graph,
  { pixelSize, excluded = [], disabled = false }: SnapOptions
): SnapResult {
  const result = new Point(point.x, point.y);
  if (disabled || !isSnappingEnabled()) {
    return { point: result, guides: [] };
  }

  const { snapToGrid, snapToVertices, gridSize, canvasSize } = GlobalSettings.instance;
  const excludedNodes = new Set(excluded);
  const others = snapToVertices
    ? graph.getAllNodes().filter((node) => !excludedNodes.has(node))
    : [];
  const aligned: Point[] = [];

  (["x", "y"] as const).forEach((axis) => {
    const otherAxis = axis === "x" ? "y" : "x";
    let best: { target: Point; offset: number; distance: number } | null = null;
    others.forEach(({ coordinates }) => {
      const offset = Math.abs(coordinates[axis] - point[axis]);
      const distance = Math.abs(coordinates[otherAxis] - point[otherAxis]);
      if (
        offset <= ALIGNMENT_DISTANCE * pixelSize &&
        (!best || offset < best.offset || (offset === best.offset && distance < best.distance))
      ) {
        best = { target: coordinates, offset, distance };
      }
    });
    // (TypeScript does not notice assignments in callbacks)
    const target = (best as { target: Point } | null)?.target;
    if (target) {
      result[axis] = target[axis];
      aligned.push(target);
    } else if (snapToGrid) {
      const lastLine = Math.floor(canvasSize[axis] / gridSize);
      const line = Math.min(lastLine, Math.max(0, Math.round(point[axis] / gridSize)));
      result[axis] = line * gridSize;
    }
  });

  return {
    point: result,
    guides: aligned.map(({ x, y }): [Point, Point] => [result, new Point(x, y)]),
  };
}

/**
 * Draw the lines that show what a vertex is aligned with
 */
export function createGuideDrawables(guides: [Point, Point][], pixelSize: number): Drawable[] {
  return guides.length > 0
    ? [new LineSegments(guides, pixelSize, GUIDE_COLOUR, 4 * pixelSize)]
    : [];
}

/**
 * Draw the grid, if vertices snap to it
 */
export function createGridDrawables(pixelSize: number): Drawable[] {
  const { snapToGrid, gridSize, canvasSize } = GlobalSettings.instance;
  if (!snapToGrid) {
    return [];
  }
  const distance = gridSize * Math.ceil((MIN_GRID_LINE_DISTANCE * pixelSize) / gridSize);
  const segments: [Point, Point][] = [];
  for (let x = distance; x < canvasSize.x; x += distance) {
    segments.push([new Point(x, 0), new Point(x, canvasSize.y)]);
  }
  for (let y = distance; y < canvasSize.y; y += distance) {
    segments.push([new Point(0, y), new Point(canvasSize.x, y)]);
  }
  return [new LineSegments(segments, pixelSize, GRID_COLOUR)];
}
