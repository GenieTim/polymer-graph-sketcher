import { Point } from "../models/Point";
import { GlobalSettings } from "../utils/GlobalSettings";
import { Drawable } from "./Drawable";

export class Line implements Drawable {
  from: Point;
  to: Point;
  dashed: boolean;
  zigZagged: boolean;
  color: string;
  lineWidth: number;
  zigzagSpacing: number;
  oneZigZagLength: number;
  straightLengthWhenZigZag: number;
  lineRadians: number;
  lineLength: number;

  constructor(
    fromPoint: Point,
    toPoint: Point,
    zigZagged = false,
    color = "#000",
    lineWidth = 2,
    zigzagSpacing = 6, // 10 pixels between each zig zag "wave"
    oneZigZagLength = 4, // Length of one zig zag line - will in reality be doubled see below usage
    straightLengthWhenZigZag = 2 // Length of the first and last straight bit - so we do not zig zag all the line
  ) {
    this.from = fromPoint;
    this.to = toPoint;
    this.dashed = false;
    this.zigZagged = zigZagged;
    this.color = color;
    this.lineWidth = lineWidth;

    this.zigzagSpacing = zigzagSpacing;
    this.oneZigZagLength = oneZigZagLength;
    this.straightLengthWhenZigZag = straightLengthWhenZigZag;

    // Get the radian angle of the line
    this.lineRadians = Math.atan2(
      this.to.y - this.from.y,
      this.to.x - this.from.x
    );

    // Get the length of the line
    const a = this.from.x - this.to.x;
    const b = this.from.y - this.to.y;
    this.lineLength = Math.sqrt(a * a + b * b);
  }

  setFrom(point: Point) {
    this.from = point;
  }

  setTo(point: Point) {
    this.to = point;
  }

  getFrom() {
    return this.from;
  }

  getTo() {
    return this.to;
  }

  draw(ctx: CanvasRenderingContext2D) {
    const settings = GlobalSettings.instance;
    // handle PBC if needed
    var dx = this.to.x - this.from.x;
    var dy = this.to.y - this.from.y;
    const yPBC = Math.abs(dy) > 0.5001 * settings.canvasSize.y;
    const xPBC = Math.abs(dx) > 0.5001 * settings.canvasSize.x;
    if ((yPBC || xPBC) && !settings.disablePBC) {
      // rather than taking the long path, we apply periodic boundary conditions
      // and draw two lines to the boundary instead of the long path
      [
        new Line(
          new Point(this.from.x, this.from.y),
          new Point(
            this.to.x + settings.canvasSize.x * (xPBC ? (dx < 0 ? 1 : -1) : 0),
            this.to.y + settings.canvasSize.y * (yPBC ? (dy < 0 ? 1 : -1) : 0)
          ),
          this.zigZagged,
          this.color,
          this.lineWidth,
          this.zigzagSpacing,
          this.oneZigZagLength,
          this.straightLengthWhenZigZag
        ),
        new Line(
          new Point(this.to.x, this.to.y),
          new Point(
            this.from.x +
              settings.canvasSize.x * (xPBC ? (dx < 0 ? -1 : 1) : 0),
            this.from.y + settings.canvasSize.y * (yPBC ? (dy < 0 ? -1 : 1) : 0)
          ),
          this.zigZagged,
          this.color,
          this.lineWidth,
          this.zigzagSpacing,
          this.oneZigZagLength,
          this.straightLengthWhenZigZag
        ),
      ].forEach((line: Line) => line.draw(ctx));
      return;
    }

    // no PBC -> draw the line

    if (this.dashed) {
      ctx.setLineDash([4, 2]);
    }

    ctx.lineCap = "round";
    ctx.lineWidth = this.lineWidth;
    ctx.strokeStyle = this.color;
    if (this.zigZagged) {
      this.drawZigZagged(ctx);
    } else {
      ctx.beginPath();
      ctx.moveTo(this.from.x, this.from.y);
      ctx.lineTo(this.to.x, this.to.y);
    }
    ctx.stroke();
  }

  /**
   * Get the corners of the zig zag line, in coordinates along (x) and
   * perpendicular to (y) the line. x never decreases.
   */
  protected getZigZagPoints(): Point[] {
    const start = this.straightLengthWhenZigZag;
    const end = this.lineLength - this.straightLengthWhenZigZag;
    if (end <= start) {
      // Too short to zig zag
      return [new Point(0, 0), new Point(this.lineLength, 0)];
    }

    const points = [new Point(0, 0), new Point(start, 0)];
    // Leave at least the usual distance between a tooth and the center line before the end:
    // a tooth closer to it, or even beyond, gives a sharp corner that is drawn as a long spike
    const lastTooth = end - this.zigzagSpacing / 2;
    for (let n = 1; n * this.zigzagSpacing <= lastTooth; n++) {
      // Each and other time up and down
      const y = n % 2 == 1 ? -this.oneZigZagLength : this.oneZigZagLength;
      points.push(new Point(n * this.zigzagSpacing, y));
    }
    // Back to the center vertically, and draw the last bit straight
    points.push(new Point(end, 0), new Point(this.lineLength, 0));
    return points;
  }

  /**
   * Create the path of the zig zag line
   *
   * @param length - How much of the line to draw, measured along the straight line
   */
  protected drawZigZagged(
    ctx: CanvasRenderingContext2D,
    length: number = this.lineLength
  ) {
    // Save the current drawing state
    ctx.save();

    // Begin the new path
    ctx.beginPath();

    //Set the new 0, 0
    ctx.translate(this.from.x, this.from.y);

    // Rotate the canvas so we can treat it like straight
    ctx.rotate(this.lineRadians);

    const points = this.getZigZagPoints();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const previous = points[i - 1];
      const point = points[i];
      if (point.x > length) {
        // The line ends within this segment
        const fraction = (length - previous.x) / (point.x - previous.x);
        ctx.lineTo(length, previous.y + (point.y - previous.y) * fraction);
        break;
      }
      ctx.lineTo(point.x, point.y);
    }

    // Restore the previous drawing state
    ctx.restore();
  }

  setDashed(enable: boolean) {
    this.dashed = enable;
  }

  setZigZagged(enable: boolean) {
    this.zigZagged = enable;
  }
}
