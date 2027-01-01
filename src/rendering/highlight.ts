import { Node, type Arrow, type Edge, type Graph } from "../models";
import { Circle } from "./Circle";
import { getVisibleNodeRadius } from "../models/Graph";
import type { Drawable } from "./Drawable";
import { LineSegments } from "./LineSegments";

/** How far a highlight extends beyond the item, in pixels on the screen */
const HIGHLIGHT_MARGIN = 3;

/**
 * Create a halo around an item of the graph. To be drawn above the edges, but below the nodes.
 *
 * @param colour - Should be transparent, to keep edges visible
 * @param pixelSize - The size of a pixel on the screen, in canvas units
 */
export function createHighlight(
  graph: Graph,
  item: Node | Edge | Arrow,
  colour: string,
  pixelSize: number
): Drawable {
  const margin = HIGHLIGHT_MARGIN * pixelSize;
  if (item instanceof Node) {
    return new Circle(
      item.coordinates,
      getVisibleNodeRadius(item) + margin,
      1,
      colour,
      "transparent"
    );
  }
  const line = graph.createConnectionLine(item);
  return new LineSegments(
    line.getDrawnSegments(),
    2 * (line.visibleHalfWidth + margin),
    colour
  );
}
