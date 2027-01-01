import type { Application } from "../core/Application";
import { Container } from "../core/Container";
import { Observable } from "../core/Observable";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { DisplayCanvas } from "../facades/DisplayCanvas";
import { Point } from "../models";
import type { Drawable } from "../rendering";
import { isTextField } from "../utils/dom";
import type { GlobalSettings } from "../utils/GlobalSettings";

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** The levels that zooming in and out step by step goes through */
const ZOOM_LEVELS = [MIN_ZOOM, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, MAX_ZOOM];

/** How much scrolling by one pixel zooms */
const WHEEL_ZOOM_SPEED = 0.01;
/** Limits the effect of a mouse wheel, which scrolls by about 100 pixels at once */
const MAX_WHEEL_DELTA = 25;
/** The height assumed for a line, if the wheel scrolls in lines instead of pixels */
const WHEEL_LINE_HEIGHT = 16;

/** A position on the screen, as in mouse events */
type ClientPosition = Pick<MouseEvent, "clientX" | "clientY">;

/** Safari reports pinching on a trackpad with these non-standard events */
type GestureEvent = UIEvent & ClientPosition & { scale: number };

/**
 * Service for which part of the canvas is visible, and how large: zooming and panning.
 *
 * The canvas is zoomed by the size it is displayed at, and panned by scrolling the element
 * around it. Neither changes the drawing.
 */
export class ViewportService {
  /** Notifies with the new zoom level */
  readonly changes = new Observable<number>();
  private currentZoom = 1;
  private canvas: HTMLCanvasElement;
  /** The area that scrolls */
  private viewport: HTMLElement | null;
  private display: DisplayCanvas;

  /** Where the mouse is, if it is above the canvas */
  private pointer: ClientPosition | null = null;
  private isPointerInViewport = false;
  private isToolPressed = false;
  private isSpaceHeld = false;
  /** The mouse position up to which was panned, while panning */
  private panPosition: ClientPosition | null = null;
  private ignoresNextClick = false;
  private toolCursor = "";
  private gestureStartZoom = 1;
  /** What the last zoom kept in place */
  private lastAnchor: (ClientPosition & { point: Point; scrollPosition: string }) | null = null;

  constructor(private container: Container) {
    this.canvas = container.get<CanvasFacade>("canvas").canvas;
    this.viewport = document.getElementById("canvas-viewport") ?? this.canvas.parentElement;
    this.display = new DisplayCanvas(this.canvas);
  }

  /** How large the canvas is displayed; 1 for its actual size */
  get zoom(): number {
    return this.currentZoom;
  }

  get canZoomIn(): boolean {
    return this.currentZoom < MAX_ZOOM;
  }

  get canZoomOut(): boolean {
    return this.currentZoom > MIN_ZOOM;
  }

  /** Whether the mouse button is held down on the canvas, e.g. to drag something */
  get isInUse(): boolean {
    return this.isToolPressed;
  }

  /**
   * Zoom, within the supported range
   *
   * @param anchor - The position on the screen that keeps showing the same part of the
   *                 canvas, if possible; the centre of the visible area by default
   */
  setZoom(zoom: number, anchor: ClientPosition = this.getCentre()): void {
    const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    if (!Number.isFinite(newZoom) || newZoom === this.currentZoom || this.isExporting) {
      return;
    }
    const point = this.getAnchoredPoint(anchor);
    this.currentZoom = newZoom;
    this.updateDisplayedSize();
    const displaced = this.toCanvasPoint(anchor);
    this.viewport?.scrollBy({
      left: (point.x - displaced.x) * newZoom,
      top: (point.y - displaced.y) * newZoom,
      behavior: "instant",
    });
    const { clientX, clientY } = anchor;
    this.lastAnchor = { clientX, clientY, point, scrollPosition: this.getScrollPosition() };
    this.container.get<Application>("app").render();
    this.changes.notify(newZoom);
  }

  /** Zoom in to the next level */
  zoomIn(): void {
    this.setZoom(ZOOM_LEVELS.find((level) => level > this.currentZoom * 1.001) ?? MAX_ZOOM);
  }

  /** Zoom out to the next level */
  zoomOut(): void {
    this.setZoom(
      [...ZOOM_LEVELS].reverse().find((level) => level < this.currentZoom / 1.001) ?? MIN_ZOOM
    );
  }

  /**
   * Zoom such that the whole canvas is visible, and as large as possible
   */
  zoomToFit(): void {
    if (!this.viewport) {
      return;
    }
    const { style } = this.viewport;
    const { overflow } = style;
    // Scroll bars will not be needed anymore
    style.overflow = "hidden";
    const { clientWidth, clientHeight } = this.viewport;
    const padding = getComputedStyle(this.viewport);
    style.overflow = overflow;

    const getFactor = (
      available: number,
      paddings: string[],
      border: number,
      canvasSize: number
    ) =>
      paddings.reduce((size, value) => size - (parseFloat(value) || 0), available - border) /
      canvasSize;
    const { offsetWidth, offsetHeight, width, height } = this.canvas;
    const zoom = Math.min(
      getFactor(
        clientWidth,
        [padding.paddingLeft, padding.paddingRight],
        offsetWidth - this.canvas.clientWidth,
        width
      ),
      getFactor(
        clientHeight,
        [padding.paddingTop, padding.paddingBottom],
        offsetHeight - this.canvas.clientHeight,
        height
      )
    );
    if (zoom > 0) {
      // Round down, as the slightest excess brings the scroll bars back
      this.setZoom(Math.floor(zoom * 1000) / 1000);
    }
  }

  /**
   * Get where the mouse is, in canvas coordinates, or null if it is not above the canvas
   */
  getPointerPosition(): Point | null {
    return this.pointer && this.toCanvasPoint(this.pointer);
  }

  /**
   * Set the cursor of the current tool. It is shown unless the mouse currently pans.
   */
  setToolCursor(cursor: string): void {
    this.toolCursor = cursor;
    this.updateCursor();
  }

  /**
   * Show elements given in canvas coordinates on the screen, as sharp as it allows
   */
  draw(elements: Drawable[]): void {
    this.display.draw(elements, this.currentZoom);
  }

  /**
   * Show what is drawn on the actual canvas, as during exports
   */
  showActualCanvas(): void {
    this.display.hide();
  }

  /**
   * Display the canvas at the size given by its own one and the zoom.
   * To be called whenever the size of the canvas may have changed.
   */
  updateDisplayedSize(): void {
    const width = `${this.canvas.width * this.currentZoom}px`;
    const height = `${this.canvas.height * this.currentZoom}px`;
    [this.canvas, document.getElementById("canvas-parent")].forEach((element) => {
      if (element && (element.style.width !== width || element.style.height !== height)) {
        element.style.width = width;
        element.style.height = height;
      }
    });
  }

  /**
   * Attach the event listeners for zooming and panning.
   * Those for the mouse come before all others, to keep the tools from reacting to panning.
   */
  attachEventListeners(): void {
    this.viewport?.addEventListener("wheel", this.handleWheel, { passive: false });
    this.viewport?.addEventListener("gesturestart", this.handleGesture, { passive: false });
    this.viewport?.addEventListener("gesturechange", this.handleGesture, { passive: false });
    window.addEventListener("mousedown", this.handleMouseDown, true);
    window.addEventListener("mousemove", this.handleMouseMove, true);
    window.addEventListener("mouseup", this.handleMouseUp, true);
    window.addEventListener("click", this.handleClick, true);
    window.addEventListener("contextmenu", this.handleContextMenu, true);
    window.addEventListener("keydown", this.handleKeyDown, true);
    window.addEventListener("keyup", this.handleKeyUp, true);
    window.addEventListener("blur", this.handleBlur);
    window.addEventListener("resize", this.handleWindowResize);
  }

  /**
   * Detach all event listeners, and remove what was added to the page
   */
  destroy(): void {
    this.viewport?.removeEventListener("wheel", this.handleWheel);
    this.viewport?.removeEventListener("gesturestart", this.handleGesture);
    this.viewport?.removeEventListener("gesturechange", this.handleGesture);
    window.removeEventListener("mousedown", this.handleMouseDown, true);
    window.removeEventListener("mousemove", this.handleMouseMove, true);
    window.removeEventListener("mouseup", this.handleMouseUp, true);
    window.removeEventListener("click", this.handleClick, true);
    window.removeEventListener("contextmenu", this.handleContextMenu, true);
    window.removeEventListener("keydown", this.handleKeyDown, true);
    window.removeEventListener("keyup", this.handleKeyUp, true);
    window.removeEventListener("blur", this.handleBlur);
    window.removeEventListener("resize", this.handleWindowResize);
    this.display.remove();
  }

  private get isExporting(): boolean {
    return this.container.get<GlobalSettings>("settings").isScaled;
  }

  private toCanvasPoint({ clientX, clientY }: ClientPosition): Point {
    return this.container.get<CanvasFacade>("canvas").clientToCanvasCoordinates(clientX, clientY);
  }

  private getScrollPosition(): string {
    return `${this.viewport?.scrollLeft},${this.viewport?.scrollTop}`;
  }

  /**
   * Get the point of the canvas to keep in place while zooming. While zooming continues at
   * the same position, it stays the same one: scrolling is not exact, and not possible at
   * all as long as the canvas is smaller than the visible area.
   */
  private getAnchoredPoint(anchor: ClientPosition): Point {
    const last = this.lastAnchor;
    return last &&
      last.clientX === anchor.clientX &&
      last.clientY === anchor.clientY &&
      last.scrollPosition === this.getScrollPosition()
      ? last.point
      : this.toCanvasPoint(anchor);
  }

  private getCentre(): ClientPosition {
    const { left, top } = (this.viewport ?? this.canvas).getBoundingClientRect();
    const { clientWidth, clientHeight } = this.viewport ?? this.canvas;
    return { clientX: left + clientWidth / 2, clientY: top + clientHeight / 2 };
  }

  private updateCursor(): void {
    const isPanReady = this.isSpaceHeld && this.isPointerInViewport;
    this.canvas.style.cursor = this.panPosition
      ? "grabbing"
      : isPanReady
        ? "grab"
        : this.toolCursor;
  }

  /**
   * Zoom with the wheel and Ctrl or Cmd. Browsers also report pinching on a trackpad this way.
   */
  private handleWheel = (event: WheelEvent): void => {
    if (!event.ctrlKey && !event.metaKey) {
      return; // scroll
    }
    event.preventDefault(); // else, the whole page is zoomed
    const pixels =
      event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : WHEEL_LINE_HEIGHT);
    const delta = Math.min(MAX_WHEEL_DELTA, Math.max(-MAX_WHEEL_DELTA, pixels));
    this.setZoom(this.currentZoom * Math.exp(-delta * WHEEL_ZOOM_SPEED), event);
  };

  private handleGesture = (event: Event): void => {
    event.preventDefault();
    const gesture = event as GestureEvent;
    if (event.type === "gesturestart") {
      this.gestureStartZoom = this.currentZoom;
    } else {
      this.setZoom(this.gestureStartZoom * gesture.scale, gesture);
    }
  };

  private handleMouseDown = (event: MouseEvent): void => {
    this.ignoresNextClick = false;
    const isInViewport = Boolean(this.viewport?.contains(event.target as Element | null));
    const isPan = event.button === 1 || (event.button === 0 && this.isSpaceHeld);
    if (isInViewport && isPan) {
      // This also prevents the automatic scrolling that some browsers start with the middle button
      event.preventDefault();
      event.stopPropagation();
      this.ignoresNextClick = event.button === 0;
      this.panPosition = { clientX: event.clientX, clientY: event.clientY };
      this.updateCursor();
    } else if (event.button === 0) {
      this.isToolPressed = event.target === this.canvas;
    }
  };

  private handleMouseMove = (event: MouseEvent): void => {
    const { clientX, clientY } = event;
    this.pointer = event.target === this.canvas ? { clientX, clientY } : null;
    this.isPointerInViewport = Boolean(this.viewport?.contains(event.target as Element | null));
    if (this.panPosition) {
      event.stopPropagation();
      this.viewport?.scrollBy({
        left: this.panPosition.clientX - clientX,
        top: this.panPosition.clientY - clientY,
        behavior: "instant",
      });
      this.panPosition = { clientX, clientY };
    }
  };

  private handleMouseUp = (event: MouseEvent): void => {
    if (this.panPosition) {
      event.stopPropagation();
      this.panPosition = null;
      this.updateCursor();
    } else if (event.button === 0) {
      this.isToolPressed = false;
    }
  };

  /** On macOS, a click with Ctrl opens the context menu, and no mouse up event may follow */
  private handleContextMenu = (event: MouseEvent): void => {
    if (event.ctrlKey) {
      this.isToolPressed = false;
    }
  };

  /** The browser also fires a click at the end of panning with the left button */
  private handleClick = (event: MouseEvent): void => {
    if (this.ignoresNextClick) {
      event.stopPropagation();
      event.preventDefault();
      this.ignoresNextClick = false;
    }
  };

  /**
   * Holding Space allows to pan, as long as the mouse is above the canvas or next to it.
   * Otherwise, it is meant for the button or the field that has the focus.
   */
  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== "Space" || isTextField(event.target)) {
      return;
    }
    if (this.isSpaceHeld || this.isPointerInViewport) {
      event.preventDefault(); // neither scroll nor press a button that still has the focus
      this.isSpaceHeld = true;
      this.updateCursor();
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === "Space" && this.isSpaceHeld) {
      event.preventDefault();
      this.isSpaceHeld = false;
      this.updateCursor();
    }
  };

  /** Without the focus, releasing the button or key may go unnoticed */
  private handleBlur = (): void => {
    this.isSpaceHeld = false;
    this.isToolPressed = false;
    this.panPosition = null;
    this.updateCursor();
  };

  /** Also happens when the page is moved to a screen with another resolution, or zoomed */
  private handleWindowResize = (): void => {
    if (!this.isExporting) {
      this.container.get<Application>("app").render();
    }
  };
}
