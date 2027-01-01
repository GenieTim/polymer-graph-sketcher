import { Point } from "../models/Point";
import { Drawable } from "./Drawable";

/**
 * Draws other drawables, but only the part of them inside a rectangle
 */
export class ClippedGroup implements Drawable {
  constructor(
    public topLeft: Point,
    public width: number,
    public height: number,
    public children: Drawable[]
  ) {}

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.topLeft.x, this.topLeft.y, this.width, this.height);
    ctx.clip();
    this.children.forEach((child) => child.draw(ctx));
    ctx.restore();
  }
}
