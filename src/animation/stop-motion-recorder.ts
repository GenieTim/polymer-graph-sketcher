/**
 * Stop-Motion Recorder Module
 * 
 * Allows manual frame-by-frame recording by capturing graph state snapshots on demand.
 * Users can click a button to record each frame, make manual changes, then record
 * the next frame, building up a stop-motion animation.
 * 
 * Only the graph states are captured. They are rendered when encoding the video,
 * so that the video can have a higher resolution than the canvas on the page.
 */

import { VideoEncoder } from './video-encoder';
import { Graph } from '../models';
import type { Drawable } from '../rendering';
import {
  diffGraphStates,
  applyGraphState,
  getCommonState,
  interpolateNodePositions,
  interpolateLineWidths,
  createEdgeAnimationDrawables,
  createArrowAnimationDrawables,
} from './interpolation';

export interface GraphState {
  nodes: Map<number, { x: number; y: number; radius: number; strokeWidth: number; fillColor: string; strokeColor: string }>;
  edges: Array<{ fromId: number; toId: number; color: string; weight: number }>;
  arrows: Array<{ fromId: number; toId: number; color: string; width: number; headAtStart: boolean; headAtEnd: boolean }>;
  zigzagSpacing?: number;
  zigzagLength?: number;
  zigzagEndLengths?: number;
}

export interface StopMotionFrame {
  graphState: GraphState;
  timestamp: number;
  duration: number; // Duration in ms for the transition TO this frame from the previous frame
}

export interface StopMotionRecorderOptions {
  canvas: HTMLCanvasElement;
  frameDuration?: number; // Default duration in ms to display each captured frame
  renderCallback?: (graph: Graph, extraElements?: any[]) => void; // Callback to render with a specific graph and extra elements
}

/**
 * Records frames manually for stop-motion animation
 */
export class StopMotionRecorder {
  public readonly options: StopMotionRecorderOptions;
  private cels: StopMotionFrame[] = [];
  private frameDuration: number;
  private isRecording: boolean = false;
  private graphStateProvider: (() => GraphState) | null = null;
  private renderCallback: ((graph: Graph, extraElements?: any[]) => void) | null = null;

  constructor(options: StopMotionRecorderOptions) {
    this.options = options;
    this.frameDuration = options.frameDuration || 500; // Default 0.5 seconds per frame
    this.renderCallback = options.renderCallback || null;
  }

  /**
   * Set a function that provides the current graph state
   * This enables interpolation between frames
   */
  setGraphStateProvider(provider: () => GraphState): void {
    this.graphStateProvider = provider;
  }

  /**
   * Set a callback function that renders the application
   * This enables using the full rendering pipeline including background and borders
   */
  setRenderCallback(callback: (graph: Graph, extraElements?: any[]) => void): void {
    this.renderCallback = callback;
  }

  /**
   * Start a new stop-motion recording session
   */
  start(): void {
    if (this.isRecording) {
      console.warn('Stop-motion recording already in progress');
      return;
    }
    
    this.cels = [];
    this.isRecording = true;
    console.log('Stop-motion recording started');
  }

  /**
   * Capture the current graph state as a frame
   * 
   * @param customDuration Optional duration (in ms) for the transition TO this frame from the previous frame.
   *                       This controls how long the animation/interpolation will take when transitioning
   *                       TO this captured state. Set this BEFORE capturing to control the timing of the
   *                       incoming transition. For example:
   *                       - Large changes + large duration = smooth, slow animation
   *                       - Small changes + small duration = quick, snappy animation
   *                       This enables creating videos with approximately regular movement speed.
   */
  captureFrame(customDuration?: number): void {
    if (!this.isRecording) {
      throw new Error('Not currently recording. Call start() first.');
    }

    // Capture graph state if provider is set
    const graphState = this.graphStateProvider ? this.graphStateProvider() : this.getEmptyGraphState();

    this.cels.push({
      graphState,
      timestamp: Date.now(),
      duration: customDuration !== undefined ? customDuration : this.frameDuration,
    });

    console.log(`Frame ${this.cels.length} captured (duration: ${customDuration !== undefined ? customDuration : this.frameDuration}ms)`);
  }

  /**
   * Get an empty graph state (for backward compatibility)
   */
  private getEmptyGraphState(): GraphState {
    return {
      nodes: new Map(),
      edges: [],
      arrows: [],
      zigzagSpacing: 4,
      zigzagLength: 3,
      zigzagEndLengths: 1.5,
    };
  }

  /**
   * Remove the last captured frame
   */
  removeLastFrame(): boolean {
    if (this.cels.length === 0) {
      return false;
    }
    
    this.cels.pop();
    console.log(`Last frame removed. ${this.cels.length} frames remaining`);
    return true;
  }

  /**
   * Stop recording and prepare for encoding
   */
  stop(): void {
    if (!this.isRecording) {
      console.warn('Not currently recording');
      return;
    }
    
    this.isRecording = false;
    console.log(`Stop-motion recording stopped. ${this.cels.length} frames captured`);
  }

  /**
   * Get the number of captured frames
   */
  getFrameCount(): number {
    return this.cels.length;
  }

  /**
   * Check if currently recording
   */
  getIsRecording(): boolean {
    return this.isRecording;
  }

  /**
   * Set the frame duration for the final video
   */
  setFrameDuration(durationMs: number): void {
    this.frameDuration = durationMs;
  }

  /**
   * Get the current frame duration
   */
  getFrameDuration(): number {
    return this.frameDuration;
  }

  /**
   * Clear all captured frames
   */
  clear(): void {
    this.cels = [];
    console.log('All frames cleared');
  }

  /**
   * Render a graph state with the full application rendering (background, border, etc.)
   *
   * @param ctx The context to render to
   * @param state The state to render
   * @param prepare Optional modification of the temporary graph, returning additional drawables
   */
  private renderState(
    ctx: CanvasRenderingContext2D,
    state: GraphState,
    prepare?: (graph: Graph) => Drawable[]
  ): void {
    if (!this.renderCallback) {
      throw new Error('Render callback not set. Call setRenderCallback() before encoding.');
    }

    const tempGraph = new Graph();
    applyGraphState(tempGraph, state);
    const extraDrawables = prepare ? prepare(tempGraph) : [];

    // Render to the main canvas, then copy to the video
    this.renderCallback(tempGraph, extraDrawables);
    ctx.drawImage(this.options.canvas, 0, 0);
  }

  /**
   * Generate interpolated frames between captured frames
   * 
   * This method creates smooth transitions by:
   * 1. Interpolating node positions and line widths between keyframes
   * 2. Showing edges/arrows that appear as growing partial lines
   * 3. Showing edges/arrows that disappear as shrinking partial lines
   * 4. Rendering with full application rendering pipeline (background, border, etc.)
   * 
   * @param fps Target frames per second for the video
   * @returns Array of render functions for each interpolated frame
   */
  private generateInterpolatedFrames(
    fps: number
  ): Array<{ render: (ctx: CanvasRenderingContext2D) => void; durationMs: number }> {
    const frameDurationMs = 1000 / fps;
    const videoFrames: Array<{ render: (ctx: CanvasRenderingContext2D) => void; durationMs: number }> = [];

    // Iterate through pairs of captured frames
    for (let i = 0; i < this.cels.length - 1; i++) {
      const prevFrame = i > 0 ? this.cels[i - 1] : null;
      const startFrame = this.cels[i];
      const endFrame = this.cels[i + 1];
      const nextFrame = i + 2 < this.cels.length ? this.cels[i + 2] : null;

      // Calculate how many intermediate frames we need based on the duration
      // Use endFrame.duration: this is the duration set BEFORE capturing the end frame,
      // representing how long we want the transition TO this frame to take
      const transitionDurationMs = endFrame.duration;
      const numIntermediateFrames = Math.max(1, Math.round(transitionDurationMs / frameDurationMs));

      // Calculate the diff once for this transition
      const diff = diffGraphStates(startFrame.graphState, endFrame.graphState);

      // The elements that are neither appearing nor disappearing, starting at the start frame.
      // The others are drawn as partial lines instead.
      const commonState = getCommonState(startFrame.graphState, diff);

      // Generate intermediate frames
      for (let j = 0; j < numIntermediateFrames; j++) {
        const progress = j / numIntermediateFrames;

        videoFrames.push({
          render: (ctx) => this.renderState(ctx, commonState, (tempGraph) => {
            // Interpolate node positions with multi-frame context for higher-order interpolation
            interpolateNodePositions(
              tempGraph,
              prevFrame ? prevFrame.graphState : null,
              startFrame.graphState,
              endFrame.graphState,
              nextFrame ? nextFrame.graphState : null,
              progress,
              diff.commonNodes
            );
            interpolateLineWidths(tempGraph, diff, progress);

            // Edges and arrows that are appearing or disappearing
            return [
              ...createEdgeAnimationDrawables(tempGraph, diff, progress),
              ...createArrowAnimationDrawables(tempGraph, diff, progress),
            ];
          }),
          durationMs: frameDurationMs,
        });
      }
    }

    // Add the final frame (hold on the last captured frame)
    const lastFrame = this.cels[this.cels.length - 1];
    videoFrames.push({
      render: (ctx) => this.renderState(ctx, lastFrame.graphState),
      durationMs: lastFrame.duration,
    });

    return videoFrames;
  }

  /**
   * Encode the captured frames into a video
   * @param interpolate Whether to interpolate between frames
   * @param onProgress Progress callback
   */
  async encode(
    interpolate: boolean = false,
    onProgress?: (current: number, total: number) => void
  ): Promise<Blob> {
    if (this.cels.length === 0) {
      throw new Error('No frames to encode. Capture some frames first.');
    }

    console.log(`Encoding ${this.cels.length} frames (interpolate: ${interpolate})`);

    const fps = 30; // Standard 30 fps for video

    // Create encoder
    const encoder = new VideoEncoder({
      width: this.options.canvas.width,
      height: this.options.canvas.height,
      fps: fps,
      // Roughly 0.1 bit per pixel, which is plenty for line art
      videoBitsPerSecond: Math.min(
        100_000_000,
        Math.max(5_000_000, this.options.canvas.width * this.options.canvas.height * fps * 0.1)
      ),
    });

    let videoFrames;

    if (interpolate) {
      // Generate interpolated frames at fps
      videoFrames = this.generateInterpolatedFrames(fps);
    } else {
      // Show each captured frame as it is
      videoFrames = this.cels.map((frame) => ({
        render: (ctx: CanvasRenderingContext2D) => this.renderState(ctx, frame.graphState),
        durationMs: frame.duration,
      }));
    }

    // Encode the video
    const blob = await encoder.encodeVideo(videoFrames, onProgress);
    
    console.log(`Video encoded: ${blob.size} bytes`);
    return blob;
  }

  /**
   * Encode and download the video
   * @param interpolate Whether to interpolate between frames
   * @param filename Output filename
   */
  async download(
    interpolate: boolean = false,
    filename: string = 'stop-motion-animation.webm'
  ): Promise<void> {
    const blob = await this.encode(interpolate);
    
    // Download the blob
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    
    // Clean up
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  /**
   * Get all captured frames (for advanced usage like interpolation)
   */
  getFrames(): StopMotionFrame[] {
    return this.cels;
  }
}

