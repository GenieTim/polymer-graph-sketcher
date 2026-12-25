/**
 * Video Encoder Module
 * 
 * Handles video encoding using a hidden canvas and MediaRecorder.
 * 
 * Key behavior:
 * - MediaRecorder timestamps frames with the time at which they are captured.
 *   Therefore, encoding must run in real time: a video of 10s takes 10s to encode.
 * - ALL animation frames are executed (e.g., simulation steps always run)
 * - Video frames are captured only when accumulated time ≥ video frame duration
 * - This ensures complete animation with accurate timing
 */

export interface VideoEncoderOptions {
  width: number;
  height: number;
  fps?: number;
  videoBitsPerSecond?: number;
  mimeType?: string;
}

export interface RenderFunction {
  (ctx: CanvasRenderingContext2D): void;
}

/**
 * Encodes video frames with precise timing control
 */
export class VideoEncoder {
  private options: Required<VideoEncoderOptions>;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private stream: MediaStream | null = null;

  constructor(options: VideoEncoderOptions) {
    this.options = {
      width: options.width,
      height: options.height,
      fps: options.fps || 30,
      videoBitsPerSecond: options.videoBitsPerSecond || 5000000,
      mimeType: options.mimeType || 'video/webm;codecs=vp9',
    };
  }

  /**
   * Initialize the encoder
   */
  private init(): void {
    if (this.canvas) return;

    // Create a hidden canvas element
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.options.width;
    this.canvas.height = this.options.height;
    this.canvas.style.display = 'none';
    document.body.appendChild(this.canvas);

    this.ctx = this.canvas.getContext('2d', { alpha: false });

    if (!this.ctx) {
      throw new Error('Failed to get 2D context from canvas');
    }

    // Check if requestFrame is supported
    const testStream = this.canvas.captureStream(0);
    const testTrack = testStream.getVideoTracks()[0] as any;
    const supportsRequestFrame = testTrack && typeof testTrack.requestFrame === 'function';
    testStream.getTracks().forEach(track => track.stop());

    // Create stream from canvas
    // Use manual frame capture (0) if supported, otherwise use the target FPS
    const capturedStream = supportsRequestFrame 
      ? this.canvas.captureStream(0) as MediaStream
      : this.canvas.captureStream(this.options.fps) as MediaStream;
    this.stream = capturedStream;

    console.log(`VideoEncoder: Using ${supportsRequestFrame ? 'manual' : 'automatic'} frame capture at ${this.options.fps} fps`);

    // Select supported mime type
    let mimeType = this.options.mimeType;
    if (!MediaRecorder.isTypeSupported(mimeType)) {
      console.warn(`${mimeType} not supported, trying vp8`);
      mimeType = 'video/webm;codecs=vp8';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        console.warn(`${mimeType} not supported, using default`);
        mimeType = 'video/webm';
      }
    }

    // Create MediaRecorder
    this.mediaRecorder = new MediaRecorder(capturedStream, {
      mimeType,
      videoBitsPerSecond: this.options.videoBitsPerSecond,
    });

    this.mediaRecorder.ondataavailable = (event: BlobEvent) => {
      if (event.data?.size > 0) {
        this.recordedChunks.push(event.data);
      }
    };

    this.recordedChunks = [];
  }

  /**
   * Encode a video from a sequence of render functions
   * Each render function is called with the canvas context and should draw one frame
   */
  async encodeVideo(
    frames: Array<{ render: RenderFunction; durationMs: number }>,
    onProgress?: (current: number, total: number) => void
  ): Promise<Blob> {
    this.init();

    const { mediaRecorder, ctx, stream, canvas } = this;
    if (!mediaRecorder || !ctx || !stream || !canvas) {
      throw new Error('Encoder not initialized');
    }

    const recorded = new Promise<Blob>((resolve, reject) => {
      mediaRecorder.onstop = () => resolve(new Blob(this.recordedChunks, { type: 'video/webm' }));
      mediaRecorder.onerror = (event) => reject((event as any).error ?? new Error('Video recording failed'));
    });

    const abort = new AbortController();
    try {
      mediaRecorder.start();
      await Promise.race([
        this.captureFrames(frames, ctx, stream, abort.signal, onProgress).then(() => {
          if (!abort.signal.aborted) {
            mediaRecorder.stop();
          }
        }),
        recorded,
      ]);
      const blob = await recorded;
      console.log(`Video encoded: ${blob.size} bytes from ${frames.length} animation frames`);
      return blob;
    } finally {
      // If the recorder failed, do not keep rendering in the background
      abort.abort();
      this.cleanup();
    }
  }

  /**
   * Render all frames and capture them at the time they should have in the video
   */
  private async captureFrames(
    frames: Array<{ render: RenderFunction; durationMs: number }>,
    ctx: CanvasRenderingContext2D,
    stream: MediaStream,
    signal: AbortSignal,
    onProgress?: (current: number, total: number) => void
  ): Promise<void> {
    const msPerFrame = 1000 / this.options.fps;
    // Without support for requestFrame, the stream captures frames automatically
    const videoTrack = stream.getVideoTracks()[0] as any;
    const requestFrame = () => videoTrack?.requestFrame?.();
    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    let startTime: number | null = null;
    let videoTime = 0; // End of the current frame in the video, in ms
    let capturedFrames = 0;

    for (let i = 0; i < frames.length; i++) {
      // ALWAYS execute the render function to update state (e.g., simulation steps),
      // even if the frame is too short to be captured
      frames[i].render(ctx);
      startTime ??= performance.now(); // do not count the slower, first rendering

      videoTime += frames[i].durationMs;
      // The tolerance avoids losing frames to floating point errors
      const framesNeeded = Math.floor(videoTime / msPerFrame + 1e-6);
      if (framesNeeded > capturedFrames) {
        requestFrame();
        capturedFrames = framesNeeded;
        // Aiming for the absolute time, delays do not add up
        const endTime = startTime + capturedFrames * msPerFrame;
        do {
          await sleep(Math.max(0, endTime - performance.now()));
        } while (performance.now() < endTime && !signal.aborted);
      }
      if (signal.aborted) {
        return;
      }

      onProgress?.(i + 1, frames.length);
    }

    // The video ends with the last captured frame: repeat it, so that it is shown for its full
    // duration. An unchanged canvas is not captured again, hence the redrawing.
    ctx.drawImage(ctx.canvas, 0, 0);
    requestFrame();
    // Large frames take a while to arrive at the recorder
    await sleep(500);
  }

  /**
   * Cleanup resources
   */
  private cleanup(): void {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    this.stream = null;
    this.mediaRecorder = null;
    this.ctx = null;
    this.canvas = null;
  }

  /**
   * Create a render function that copies from a source canvas
   */
  static createCanvasCopyRenderer(sourceCanvas: HTMLCanvasElement): RenderFunction {
    return (ctx) => {
      ctx.drawImage(sourceCanvas, 0, 0);
    };
  }
}
