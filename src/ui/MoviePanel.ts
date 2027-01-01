import type { Container } from "../core/Container";
import type { CommandRegistry } from "../core/CommandRegistry";
import { applyGraphState } from "../animation/interpolation";
import type { StopMotionFrame } from "../animation/stop-motion-recorder";
import type { MovieFacade } from "../facades/MovieFacade";
import type { UIFacade } from "../facades/UIFacade";
import { Graph } from "../models";
import type { GlobalSettings } from "../utils";
import { createElement, getRequiredElement } from "./dom";
import { showToast } from "./toast";

/** In CSS pixels */
const THUMBNAIL_HEIGHT = 56;
/** Keeps the thumbnails crisp on screens with a high resolution */
const THUMBNAIL_PIXEL_RATIO = 2;

const button = (id: string) => getRequiredElement<HTMLButtonElement>(id);

/**
 * The panel to record movies, with the captured frames. Hidden unless needed.
 */
export class MoviePanel {
  private element = getRequiredElement("movie-panel");
  /** Frames never change after they were captured */
  private thumbnails = new WeakMap<StopMotionFrame, string>();
  private shownFrameCount = 0;

  constructor(private container: Container) {}

  attachEventListeners(): void {
    const onClick = (id: string, handler: () => void) =>
      button(id).addEventListener("click", handler);
    onClick("startStopMotionBtn", () => this.start());
    onClick("captureFrameBtn", () => this.capture());
    onClick("removeLastFrameBtn", () => this.removeLast());
    onClick("stopStopMotionBtn", () => this.stop());
    onClick("createStopMotionMovieBtn", () => void this.createMovie());
    onClick("clearStopMotionFramesBtn", () => this.clear());

    this.movie.changes.subscribe(() => this.update());
    this.update();
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  setOpen(open: boolean): void {
    this.element.hidden = !open;
    this.container.get<CommandRegistry>("commands").changes.notify();
  }

  /**
   * Capture the current drawing. Only possible while recording.
   */
  capture(): void {
    if (!this.movie.isStopMotionRecording()) {
      showToast("Start the recording first.", "error");
      return;
    }
    const duration = this.ui.getInputValueAsNumber("stopMotionFrameDuration");
    if (!(duration > 0)) {
      showToast("The duration of a frame must be a positive number.", "error");
      return;
    }
    const frameCount = this.movie.captureStopMotionFrame(duration);
    this.ui.updateMovieStatus(`Frame ${frameCount} captured with a duration of ${duration} ms.`);
  }

  private get movie(): MovieFacade {
    return this.container.get<MovieFacade>("movie");
  }

  private get ui(): UIFacade {
    return this.container.get<UIFacade>("ui");
  }

  private start(): void {
    const existingFrames = this.movie.getStopMotionFrameCount();
    if (
      existingFrames > 0 &&
      !confirm(`Starting a new recording discards the ${existingFrames} frames captured before. Continue?`)
    ) {
      return;
    }
    this.movie.startStopMotionRecording();
    this.ui.updateMovieStatus("Recording started. Capture a frame, change the drawing, capture the next one.");
  }

  private removeLast(): void {
    const frameCount = this.movie.removeLastStopMotionFrame();
    this.ui.updateMovieStatus(
      frameCount > 0 ? `Last frame removed. ${frameCount} remaining.` : "All frames removed."
    );
  }

  private stop(): void {
    this.movie.stopStopMotionRecording();
    this.ui.updateMovieStatus("Recording stopped.");
  }

  private clear(): void {
    if (confirm("Are you sure you want to clear all captured frames? This cannot be undone.")) {
      this.movie.clearStopMotionFrames();
      this.ui.updateMovieStatus("All frames cleared.");
    }
  }

  /**
   * Create and download the movie. The canvas is in use meanwhile, so everything else is blocked.
   */
  private async createMovie(): Promise<void> {
    const app = getRequiredElement("app");
    const blocker = getRequiredElement("blocker");
    app.inert = true;
    blocker.hidden = false;
    try {
      await this.movie.createStopMotionMovie(this.ui.getInputChecked("stopMotionInterpolate"));
      showToast("Movie created");
    } catch (error) {
      showToast(`The movie could not be created: ${error}`, "error");
    } finally {
      app.inert = false;
      blocker.hidden = true;
    }
  }

  /**
   * Show the current state of the recording
   */
  private update(): void {
    const frames = this.movie.getStopMotionFrames();
    const isRecording = this.movie.isStopMotionRecording();
    const isEmpty = frames.length === 0;
    const count = `${frames.length} ${frames.length === 1 ? "frame" : "frames"}`;

    this.ui.updateStopMotionIndicator(
      isRecording ? `Recording: ${count}` : isEmpty ? "Not recording" : `${count} captured`
    );
    getRequiredElement("stopMotionIndicator").classList.toggle("is-recording", isRecording);
    button("startStopMotionBtn").disabled = isRecording;
    button("stopStopMotionBtn").disabled = !isRecording;
    button("captureFrameBtn").disabled = !isRecording;
    button("removeLastFrameBtn").disabled = isEmpty;
    button("clearStopMotionFramesBtn").disabled = isEmpty || isRecording;
    button("createStopMotionMovieBtn").disabled = isEmpty;

    this.updateFrames(frames);
    if (frames.length > this.shownFrameCount && !this.isOpen) {
      this.element.hidden = false; // e.g. after opening a file with frames
    }
    this.shownFrameCount = frames.length;
    // Whether a frame can be captured
    this.container.get<CommandRegistry>("commands").changes.notify();
  }

  private updateFrames(frames: readonly StopMotionFrame[]): void {
    const strip = getRequiredElement("movie-frames");
    strip.replaceChildren(
      ...frames.map((frame, i) =>
        createElement(
          "li",
          {},
          createElement("img", {
            src: this.getThumbnail(frame),
            alt: `Frame ${i + 1}`,
            height: String(THUMBNAIL_HEIGHT),
          }),
          createElement("span", {}, `${i + 1}`),
          createElement("span", { class: "text-secondary" }, `${frame.duration} ms`)
        )
      )
    );
    getRequiredElement("movie-help").hidden = frames.length > 0;
    if (frames.length > this.shownFrameCount) {
      strip.scrollLeft = strip.scrollWidth;
    }
  }

  private getThumbnail(frame: StopMotionFrame): string {
    let thumbnail = this.thumbnails.get(frame);
    if (thumbnail === undefined) {
      thumbnail = this.renderThumbnail(frame);
      this.thumbnails.set(frame, thumbnail);
    }
    return thumbnail;
  }

  /**
   * Draw a frame, without touching the graph and the canvas of the application
   */
  private renderThumbnail(frame: StopMotionFrame): string {
    const { canvasSize, backgroundColor } = this.container.get<GlobalSettings>("settings");
    const scale = (THUMBNAIL_HEIGHT * THUMBNAIL_PIXEL_RATIO) / canvasSize.y;
    const canvas = createElement("canvas");
    canvas.width = Math.max(1, Math.round(canvasSize.x * scale));
    canvas.height = THUMBNAIL_HEIGHT * THUMBNAIL_PIXEL_RATIO;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(scale, scale);

    const graph = new Graph();
    applyGraphState(graph, frame.graphState);
    graph.toDrawables().forEach((drawable) => drawable.draw(ctx));
    return canvas.toDataURL();
  }
}
