import { Container } from "../core/Container";
import type { Application } from "../core/Application";
import type { CanvasFacade } from "../facades/CanvasFacade";
import type { GlobalSettings } from "../utils/GlobalSettings";
import { SVGCanvasRenderingContext2D } from "../rendering";
import { setPngResolution } from "../rendering/pngResolution";
import { downloadBlob } from "../utils/dom";
import { limitScaleFactor } from "./ScalingService";

export type ExportFormat = "png" | "svg";

/** The width of an exported image. The height follows from the aspect ratio of the canvas. */
export type ExportWidth =
  | { unit: "px"; width: number }
  /** `dpi` only affects PNGs */
  | { unit: "mm"; width: number; dpi: number };

export interface ExportOptions {
  format: ExportFormat;
  /** If false, the background has the colour chosen for the canvas */
  transparentBackground: boolean;
  includeBorder: boolean;
  size: ExportWidth;
}

/** Common image sizes. Anything else is a custom size. */
export const EXPORT_PRESETS: readonly { id: string; label: string; size: ExportWidth }[] = [
  { id: "single-300", label: "Single column (85 mm, 300 dpi)", size: { unit: "mm", width: 85, dpi: 300 } },
  { id: "single-600", label: "Single column (85 mm, 600 dpi)", size: { unit: "mm", width: 85, dpi: 600 } },
  { id: "double-300", label: "Double column (170 mm, 300 dpi)", size: { unit: "mm", width: 170, dpi: 300 } },
  { id: "double-600", label: "Double column (170 mm, 600 dpi)", size: { unit: "mm", width: 170, dpi: 600 } },
  { id: "slide", label: "Slide (1920 px)", size: { unit: "px", width: 1920 } },
];

export const DEFAULT_EXPORT_OPTIONS: Readonly<ExportOptions> = {
  format: "png",
  transparentBackground: true,
  includeBorder: false,
  size: { unit: "mm", width: 170, dpi: 300 },
};

/** The size an exported image will have */
export interface ExportSize {
  /** In pixels; for SVGs of a size in mm, as displayed at the chosen dpi */
  width: number;
  height: number;
  /** Pixels per canvas unit */
  scaleFactor: number;
  /** In mm, or null if the size was chosen in pixels */
  physicalSize: { width: number; height: number } | null;
  /** The actual resolution, lower than chosen if reduced; null if the size was chosen in pixels */
  dpi: number | null;
  /** Whether the image has fewer pixels than requested, as browsers do not support more */
  reduced: boolean;
}

/** Whether an export worked and, if not, a message that can be shown to the user */
export type ExportResult = { success: true } | { success: false; message: string };

const FILE_NAME = "polymer-graph-sketch";
const MM_PER_INCH = 25.4;
const SVG_TYPE = "image/svg+xml";

const round = (value: number, decimals: number): number => Number(value.toFixed(decimals));

/** An error with a message meant for the user */
class ExportError extends Error {}

/**
 * Calculate the size of an exported image
 *
 * @param canvasSize - The size of the canvas, in canvas units
 * @throws if the chosen width or dpi is not a positive number
 */
export function getExportSize(
  { format, size }: Pick<ExportOptions, "format" | "size">,
  canvasSize: { x: number; y: number }
): ExportSize {
  const isPositive = (value: number) => Number.isFinite(value) && value > 0;
  if (!isPositive(size.width) || (size.unit === "mm" && !isPositive(size.dpi))) {
    throw new ExportError("The size and resolution of the image must be positive numbers.");
  }

  const requestedWidth = Math.max(
    1,
    Math.round(size.unit === "mm" ? (size.width / MM_PER_INCH) * size.dpi : size.width)
  );
  const requestedFactor = requestedWidth / canvasSize.x;
  const scaleFactor =
    format === "png"
      ? limitScaleFactor(canvasSize.x, canvasSize.y, requestedFactor)
      : requestedFactor;
  const reduced = scaleFactor < requestedFactor;
  // Round reduced sizes down, to stay within the limits
  const toPixels = (length: number) =>
    Math.max(1, reduced ? Math.floor(length * scaleFactor) : Math.round(length * scaleFactor));
  const width = toPixels(canvasSize.x);

  return {
    width,
    height: toPixels(canvasSize.y),
    scaleFactor,
    physicalSize:
      size.unit === "mm"
        ? { width: size.width, height: round((size.width * canvasSize.y) / canvasSize.x, 3) }
        : null,
    dpi: size.unit === "mm" ? (reduced ? (width / size.width) * MM_PER_INCH : size.dpi) : null,
    reduced,
  };
}

/**
 * Service to export the graph as image for papers and slides, to a file or the clipboard.
 *
 * It draws the graph in canvas units to a separate canvas or SVG, so that the graph and the
 * canvas on the page stay untouched.
 */
export class ExportService {
  constructor(private container: Container) {}

  /**
   * Calculate the size that an image of the current canvas will have
   */
  getSize(options: Pick<ExportOptions, "format" | "size">): ExportSize {
    return getExportSize(options, this.container.get<GlobalSettings>("settings").canvasSize);
  }

  /**
   * Download the graph as image file
   */
  async download(options: ExportOptions = DEFAULT_EXPORT_OPTIONS): Promise<ExportResult> {
    try {
      const blob =
        options.format === "png"
          ? await this.createPng(options)
          : new Blob([this.createSvg(options)], { type: SVG_TYPE });
      downloadBlob(blob, `${FILE_NAME}.${options.format}`);
      return { success: true };
    } catch (error) {
      return this.toFailure(error, "The image could not be exported.");
    }
  }

  /**
   * Copy the graph to the clipboard, as image (PNG) or as markup (SVG).
   * Call it directly from the event handler of a click or key press: browsers refuse it otherwise.
   */
  async copyToClipboard(options: ExportOptions = DEFAULT_EXPORT_OPTIONS): Promise<ExportResult> {
    try {
      // Nothing may be awaited before the clipboard is accessed, else Safari refuses it
      await (options.format === "png" ? this.copyPng(options) : this.copySvg(options));
      return { success: true };
    } catch (error) {
      const message =
        error instanceof Error && error.name === "NotAllowedError"
          ? "The browser did not allow access to the clipboard. Download the image instead."
          : "The image could not be copied. Download it instead.";
      return this.toFailure(error, message);
    }
  }

  /**
   * Draw the graph as SVG
   */
  createSvg(options: ExportOptions): string {
    const { canvasSize } = this.container.get<GlobalSettings>("settings");
    const { width, height, physicalSize } = this.getSize(options);
    const ctx = new SVGCanvasRenderingContext2D(canvasSize.x, canvasSize.y);
    this.draw(ctx, options);
    return physicalSize
      ? ctx.toMarkup(`${physicalSize.width}mm`, `${physicalSize.height}mm`)
      : ctx.toMarkup(`${width}`, `${height}`);
  }

  /**
   * Draw the graph as PNG. The drawing itself is done when this returns; only the encoding takes longer.
   */
  async createPng(options: ExportOptions): Promise<Blob> {
    const { width, height, scaleFactor, dpi } = this.getSize(options);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new ExportError("The browser could not create an image of this size.");
    }
    ctx.scale(scaleFactor, scaleFactor);
    this.draw(ctx, options);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) {
      throw new ExportError("The browser could not create an image of this size.");
    }
    if (dpi === null) {
      return blob;
    }
    const content = new Uint8Array(await blob.arrayBuffer());
    return new Blob([setPngResolution(content, dpi)], { type: "image/png" });
  }

  private draw(ctx: CanvasRenderingContext2D, options: ExportOptions): void {
    if (this.container.get<CanvasFacade>("canvas").getScalingService().isInScaledState()) {
      // The graph is scaled for a movie or another image at the moment
      throw new ExportError("Another export is still running. Please try again once it is done.");
    }
    this.container
      .get<Application>("app")
      .getExportElements(options)
      .forEach((element) => element.draw(ctx));
  }

  private async copyPng(options: ExportOptions): Promise<void> {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      throw this.createUnavailableError();
    }
    const png = this.createPng(options);
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    } catch (error) {
      // If creating the image failed, browsers only report that there was nothing to copy
      await png;
      throw error;
    }
  }

  private async copySvg(options: ExportOptions): Promise<void> {
    const { clipboard } = navigator;
    if (!clipboard) {
      throw this.createUnavailableError();
    }
    const svg = this.createSvg(options);
    if (clipboard.write && typeof ClipboardItem !== "undefined") {
      const types = ["text/plain"];
      if (ClipboardItem.supports?.(SVG_TYPE)) {
        types.push(SVG_TYPE);
      }
      const content = types.map((type) => [type, new Blob([svg], { type })]);
      await clipboard.write([new ClipboardItem(Object.fromEntries(content))]);
    } else if (clipboard.writeText) {
      await clipboard.writeText(svg);
    } else {
      throw this.createUnavailableError();
    }
  }

  private createUnavailableError(): ExportError {
    return new ExportError(
      "This browser does not support copying images here. Download the image instead."
    );
  }

  private toFailure(error: unknown, defaultMessage: string): ExportResult {
    console.error("Export failed:", error);
    return {
      success: false,
      message: error instanceof ExportError ? error.message : defaultMessage,
    };
  }
}
