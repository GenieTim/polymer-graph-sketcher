import { Drawable } from "../rendering";
import { GlobalSettings } from "../utils/GlobalSettings";
import { Point } from "../models";
import { ScalingService } from "../services/ScalingService";

/**
 * Facade for canvas operations
 * Simplifies complex canvas manipulations
 */
export class CanvasFacade {
  public canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private scalingService: ScalingService;

  constructor(
    canvas: HTMLCanvasElement,
    ctx: CanvasRenderingContext2D,
    settings: GlobalSettings
  ) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.scalingService = new ScalingService(canvas, settings);
  }

  /**
   * Resize the canvas (simple resize without scaling graph elements)
   */
  resize(width: number, height: number): { xScaling: number; yScaling: number } {
    const prevWidth = this.canvas.width;
    const prevHeight = this.canvas.height;
    
    this.canvas.width = width;
    this.canvas.height = height;

    const xScaling = this.canvas.width / prevWidth;
    const yScaling = this.canvas.height / prevHeight;

    return { xScaling, yScaling };
  }

  /**
   * Resize canvas and scale graph elements accordingly
   * Delegates to ScalingService for consistency
   */
  resizeWithGraphScaling(
    width: number, 
    height: number, 
    rescaleElements: boolean,
    graph: any
  ): { xScaling: number; yScaling: number } {
    return this.scalingService.resizeCanvas(width, height, rescaleElements, graph);
  }

  /**
   * Clear the canvas
   */
  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /**
   * Draw elements on the canvas
   */
  draw(elements: Drawable[]): void {
    this.clear();
    elements.forEach(element => element.draw(this.ctx));
  }

  /**
   * Get canvas as data URL for export
   */
  toDataURL(type: string = "image/png"): string {
    return this.canvas.toDataURL(type);
  }

  /**
   * Get the canvas context
   */
  getContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  /**
   * Get canvas dimensions
   */
  getDimensions(): { width: number; height: number } {
    return {
      width: this.canvas.width,
      height: this.canvas.height
    };
  }

  /**
   * Convert client coordinates, e.g. of mouse events, to canvas coordinates.
   * Works wherever the canvas is scrolled to, and at whichever size it is displayed.
   */
  clientToCanvasCoordinates(clientX: number, clientY: number): Point {
    const { x, y } = this.getDisplayMapping();
    return new Point((clientX - x.origin) * x.scale, (clientY - y.origin) * y.scale);
  }

  /**
   * Get the size of a pixel on the screen (a CSS pixel), in canvas units
   */
  getPixelSize(): number {
    const { x, y } = this.getDisplayMapping();
    return Math.max(x.scale, y.scale);
  }

  /**
   * Get, for each axis, the client coordinate at which the canvas is displayed to start, and
   * the number of canvas units per pixel
   */
  private getDisplayMapping(): Record<"x" | "y", { origin: number; scale: number }> {
    const canvas = this.canvas;
    const rect = canvas.getBoundingClientRect();
    const getMapping = (
      start: number,
      displayedSize: number,
      layoutSize: number,
      innerSize: number,
      borderStart: number,
      canvasSize: number
    ) => {
      // The layout sizes, including those of the border, do not consider CSS transforms
      const transformScale = displayedSize / layoutSize || 1;
      const contentSize = displayedSize - (layoutSize - innerSize) * transformScale;
      return {
        origin: start + borderStart * transformScale,
        // Without any size, e.g. if the canvas is hidden, assume that it is not scaled
        scale: contentSize > 0 ? canvasSize / contentSize : 1,
      };
    };

    return {
      x: getMapping(
        rect.left,
        rect.width,
        canvas.offsetWidth || rect.width,
        canvas.clientWidth || rect.width,
        canvas.clientLeft,
        canvas.width
      ),
      y: getMapping(
        rect.top,
        rect.height,
        canvas.offsetHeight || rect.height,
        canvas.clientHeight || rect.height,
        canvas.clientTop,
        canvas.height
      ),
    };
  }

  /**
   * Execute a callback with scaled canvas for high-resolution rendering
   * Automatically scales up before and restores after the callback
   * 
   * This is a high-level convenience method that delegates to ScalingService
   * and handles rendering coordination.
   * 
   * Note: This method is intentionally synchronous to maintain backward compatibility.
   * For async operations, the callback can return a Promise which will be handled correctly.
   */
  withScaledCanvas<T>(
    callback: () => T | Promise<T>,
    scaleFactor: number,
    app: any,
    graph: any,
    _settings: GlobalSettings,
    evenDimensions: boolean = false
  ): T | Promise<T> {
    // Scale for export (first, as this throws if another export is running)
    this.scalingService.scaleForExport(scaleFactor, graph, evenDimensions);

    // Disable interactive rendering (selection circles, temporary elements)
    const originalRenderMode = app.renderModeInteractive.value;
    app.renderModeInteractive.value = false;

    try {
      // Execute callback
      const result = callback();
      
      // If callback returns a Promise, handle async restoration
      if (result instanceof Promise) {
        return result.then((value) => {
          // Restore from scaling
          this.scalingService.restoreFromScaling(graph);
          app.renderModeInteractive.value = originalRenderMode;
          app.render();
          return value;
        }).catch((error) => {
          // Ensure we restore even on error
          this.scalingService.restoreFromScaling(graph);
          app.renderModeInteractive.value = originalRenderMode;
          app.render();
          throw error;
        }) as Promise<T>;
      } else {
        // Synchronous path - restore immediately
        this.scalingService.restoreFromScaling(graph);
        app.renderModeInteractive.value = originalRenderMode;
        app.render();
        return result;
      }
    } catch (error) {
      // Synchronous error - restore and rethrow
      this.scalingService.restoreFromScaling(graph);
      app.renderModeInteractive.value = originalRenderMode;
      app.render();
      throw error;
    }
  }

  /**
   * Get the ScalingService instance for direct access to scaling operations
   */
  getScalingService(): ScalingService {
    return this.scalingService;
  }
}
