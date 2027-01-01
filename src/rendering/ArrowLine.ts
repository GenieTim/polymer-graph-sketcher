import { Point } from "../models/Point";
import { GlobalSettings } from "../utils/GlobalSettings";
import { getPeriodicSegments } from "../utils/PeriodicBoundaryConditions";
import { Drawable } from "./Drawable";

/**
 * Represents a line with optional arrow heads at either or both ends.
 * Arrows are drawn with an offset if they share the same nodes as an edge,
 * and the tips of the arrow heads touch the node circles.
 */
export class ArrowLine implements Drawable {
  from: Point;
  to: Point;
  color: string;
  lineWidth: number;
  headAtStart: boolean;
  headAtEnd: boolean;
  /** Offset distance when drawing parallel to an edge */
  offset: number;
  /** Size of the arrow head */
  headSize: number;
  /** Visible radius of the nodes at the endpoints, i.e., including their stroke */
  nodeRadiusFrom: number;
  nodeRadiusTo: number;

  constructor(
    fromPoint: Point,
    toPoint: Point,
    color: string = "#000",
    lineWidth: number = 2,
    headAtStart: boolean = false,
    headAtEnd: boolean = true,
    offset: number = 0,
    nodeRadiusFrom: number = 5,
    nodeRadiusTo: number = 5
  ) {
    this.from = fromPoint;
    this.to = toPoint;
    this.color = color;
    this.lineWidth = lineWidth;
    this.headAtStart = headAtStart;
    this.headAtEnd = headAtEnd;
    this.offset = offset;
    // The minimum size must follow the export scale, just like the line width does
    const minHeadSize = 8 * GlobalSettings.instance.exportScaleFactor;
    this.headSize = Math.max(minHeadSize, lineWidth * 3);
    this.nodeRadiusFrom = nodeRadiusFrom;
    this.nodeRadiusTo = nodeRadiusTo;
  }

  /**
   * Distance along the line between the center of a node and its visible edge
   */
  private getNodeMargin(nodeRadius: number): number {
    // A line moved to the side meets the circle closer to its center.
    // If it passes the node completely, it stops where the node begins.
    return Math.abs(this.offset) < nodeRadius
      ? Math.sqrt(nodeRadius ** 2 - this.offset ** 2)
      : nodeRadius;
  }

  /**
   * Calculate the start and end points, which lie on the visible edges of the nodes,
   * and the size of the arrow heads that fits in between.
   *
   * @returns null if there is no space between the nodes
   */
  private getGeometry(): { start: Point; end: Point; angle: number; headSize: number } | null {
    const dx = this.to.x - this.from.x;
    const dy = this.to.y - this.from.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    const startMargin = this.getNodeMargin(this.nodeRadiusFrom);
    const endMargin = this.getNodeMargin(this.nodeRadiusTo);
    const available = length - startMargin - endMargin;

    if (length === 0 || available <= 0) {
      return null;
    }

    // Unit vector
    const ux = dx / length;
    const uy = dy / length;

    // Apply offset perpendicular to the line direction (rotated by 90 degrees)
    const offsetX = -uy * this.offset;
    const offsetY = ux * this.offset;

    const nrOfHeads = (this.headAtStart ? 1 : 0) + (this.headAtEnd ? 1 : 0);

    return {
      start: new Point(
        this.from.x + ux * startMargin + offsetX,
        this.from.y + uy * startMargin + offsetY
      ),
      end: new Point(
        this.to.x - ux * endMargin + offsetX,
        this.to.y - uy * endMargin + offsetY
      ),
      angle: Math.atan2(dy, dx),
      headSize: Math.min(this.headSize, available / Math.max(1, nrOfHeads)),
    };
  }

  /**
   * Draw an arrow head with its tip at the specified point
   */
  private drawArrowHead(
    ctx: CanvasRenderingContext2D,
    point: Point,
    angle: number,
    headLength: number
  ): void {
    const headAngle = Math.PI / 6; // 30 degrees

    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-headLength, -headLength * Math.tan(headAngle));
    ctx.lineTo(-headLength, headLength * Math.tan(headAngle));
    ctx.closePath();

    ctx.fillStyle = this.color;
    ctx.fill();

    ctx.restore();
  }

  /**
   * Get the arrows that are actually drawn: if the way across periodic boundaries is
   * shorter, these are two arrows to the boundary instead of this one
   */
  private getImages(): ArrowLine[] {
    const segments = getPeriodicSegments(this.from, this.to);
    if (segments.length === 1) {
      return [this];
    }
    const [[from, toImage], [to, fromImage]] = segments;
    return [
      new ArrowLine(
        from,
        toImage,
        this.color,
        this.lineWidth,
        this.headAtStart,
        this.headAtEnd,
        this.offset,
        this.nodeRadiusFrom,
        this.nodeRadiusTo
      ),
      new ArrowLine(
        to,
        fromImage,
        this.color,
        this.lineWidth,
        this.headAtEnd,
        this.headAtStart,
        -this.offset, // the same side, seen from the other end
        this.nodeRadiusTo,
        this.nodeRadiusFrom
      ),
    ];
  }

  /**
   * Get the straight lines that this arrow is drawn along, considering its offset and
   * periodic boundaries. Empty if there is no space for an arrow.
   */
  getDrawnSegments(): [Point, Point][] {
    return this.getImages().flatMap((image): [Point, Point][] => {
      const geometry = image.getGeometry();
      return geometry ? [[geometry.start, geometry.end]] : [];
    });
  }

  /** Distance from the centre of the line up to which it is visible */
  get visibleHalfWidth(): number {
    return this.lineWidth / 2;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const images = this.getImages();
    if (images.length > 1) {
      images.forEach((arrow) => arrow.draw(ctx));
      return;
    }

    const geometry = this.getGeometry();
    if (!geometry) {
      return;
    }
    const { start, end, angle, headSize } = geometry;

    // The line ends at the base of the arrow heads, so that it does not stick out at their tips
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const startInset = this.headAtStart ? headSize : 0;
    const endInset = this.headAtEnd ? headSize : 0;
    const available = Math.hypot(end.x - start.x, end.y - start.y);

    // If the heads had to shrink, they fill all the space
    if (available - startInset - endInset > 1e-6 * available) {
      ctx.strokeStyle = this.color;
      ctx.lineWidth = this.lineWidth;
      ctx.lineCap = "round";

      ctx.beginPath();
      ctx.moveTo(start.x + ux * startInset, start.y + uy * startInset);
      ctx.lineTo(end.x - ux * endInset, end.y - uy * endInset);
      ctx.stroke();
    }

    // Draw arrow heads
    if (this.headAtEnd) {
      this.drawArrowHead(ctx, end, angle, headSize);
    }

    if (this.headAtStart) {
      // Arrow head at start points in opposite direction
      this.drawArrowHead(ctx, start, angle + Math.PI, headSize);
    }
  }
}
