import { Point } from "../models/Point";
import { Drawable } from "./Drawable";

/**
 * Straight lines of the same style. Unlike `Line`, they never follow periodic boundaries.
 * All are drawn at once, so that transparent ones do not get darker where they overlap.
 */
export class LineSegments implements Drawable {
  constructor(
    public segments: [Point, Point][],
    public lineWidth: number,
    public color: string,
    /** The length of dashes, or 0 for solid lines */
    public dashLength: number = 0
  ) {}

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    if (this.dashLength > 0) {
      ctx.setLineDash([this.dashLength, this.dashLength]);
    }
    ctx.lineCap = "round";
    ctx.lineWidth = this.lineWidth;
    ctx.strokeStyle = this.color;
    ctx.beginPath();
    this.segments.forEach(([from, to]) => {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    });
    ctx.stroke();
    ctx.restore();
  }
}
