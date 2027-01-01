import type { Drawable } from "../rendering";
import { limitScaleFactor } from "../services/ScalingService";

/** Limits the memory needed at high zoom levels; lines are still sharp, just not perfectly */
const MAX_DISPLAY_AREA = 2 ** 24;

/**
 * A canvas that covers the actual one on the screen, with as many pixels as the screen has
 * there. Thus, the drawing is sharp at all zoom levels, while the size of the actual canvas
 * stays equal to the size of the drawing, which exports rely on.
 */
export class DisplayCanvas {
  private element = document.createElement("canvas");
  private ctx = this.element.getContext("2d");

  /**
   * @param base - The canvas to cover. It still gets all mouse events.
   */
  constructor(private base: HTMLCanvasElement) {
    this.element.setAttribute("aria-hidden", "true");
    Object.assign(this.element.style, { position: "absolute", pointerEvents: "none" });
    base.style.display = "block";
    if (base.parentElement) {
      base.parentElement.style.position = "relative";
    }
    base.after(this.element);
  }

  /**
   * Draw elements given in the coordinates of the actual canvas
   *
   * @param zoom - The displayed size relative to the size of the actual canvas
   */
  draw(elements: Drawable[], zoom: number): void {
    const { width, height, offsetLeft, offsetTop, clientLeft, clientTop } = this.base;
    if (!this.ctx || width === 0 || height === 0) {
      return;
    }
    const scale = limitScaleFactor(
      width,
      height,
      zoom * (window.devicePixelRatio || 1),
      MAX_DISPLAY_AREA
    );
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.round(height * scale));
    if (this.element.width !== pixelWidth || this.element.height !== pixelHeight) {
      this.element.width = pixelWidth;
      this.element.height = pixelHeight;
    }
    Object.assign(this.element.style, {
      left: `${offsetLeft + clientLeft}px`,
      top: `${offsetTop + clientTop}px`,
      width: `${width * zoom}px`,
      height: `${height * zoom}px`,
      visibility: "visible",
    });

    this.ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
    this.ctx.clearRect(0, 0, width, height);
    const ctx = this.ctx;
    elements.forEach((element) => element.draw(ctx));
  }

  /** Show the actual canvas */
  hide(): void {
    this.element.style.visibility = "hidden";
  }

  remove(): void {
    this.element.remove();
  }
}
