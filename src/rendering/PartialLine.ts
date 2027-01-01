import { Point } from "../models/Point";
import { Line } from "./Line";

export class PartialLine extends Line {
  private progress: number; // 0 to 1, how much of the line to draw

  constructor(
    fromPoint: Point,
    toPoint: Point,
    progress: number = 1,
    zigZagged = false,
    color = "#000",
    lineWidth = 2,
    zigzagSpacing = 6,
    oneZigZagLength = 4,
    straightLengthWhenZigZag = 2
  ) {
    super(
      fromPoint,
      toPoint,
      zigZagged,
      color,
      lineWidth,
      zigzagSpacing,
      oneZigZagLength,
      straightLengthWhenZigZag
    );
    this.progress = Math.max(0, Math.min(1, progress));
  }

  setProgress(progress: number) {
    this.progress = Math.max(0, Math.min(1, progress));
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.progress === 0) return;
    if (this.progress === 1) {
      super.draw(ctx);
      return;
    }

    const segments = this.getDrawnSegments();
    if (segments.length > 1) {
      // For PBC, draw partial segments
      segments.forEach(([from, to]) =>
        new PartialLine(
          from,
          to,
          this.progress,
          this.zigZagged,
          this.color,
          this.lineWidth,
          this.zigzagSpacing,
          this.oneZigZagLength,
          this.straightLengthWhenZigZag
        ).draw(ctx)
      );
      return;
    }

    // Calculate partial endpoint
    const partialTo = new Point(
      this.from.x + (this.to.x - this.from.x) * this.progress,
      this.from.y + (this.to.y - this.from.y) * this.progress
    );

    if (this.dashed) {
      ctx.setLineDash([4, 2]);
    }

    ctx.lineCap = "round";
    ctx.lineWidth = this.lineWidth;
    ctx.strokeStyle = this.color;

    if (this.zigZagged) {
      this.drawZigZagged(ctx, this.lineLength * this.progress);
    } else {
      ctx.beginPath();
      ctx.moveTo(this.from.x, this.from.y);
      ctx.lineTo(partialTo.x, partialTo.y);
    }
    ctx.stroke();
  }
}
