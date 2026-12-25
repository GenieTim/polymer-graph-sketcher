import { Point } from "../models/Point";

/**
 * Interpolation mode for stop-motion animation
 */
export enum InterpolationMode {
  LINEAR = 'linear',
  CUBIC = 'cubic',
  CATMULL_ROM = 'catmull-rom'
}

/**
 * Resolution of exported movies
 */
export enum MovieResolution {
  FULL_HD = '1080p',
  QHD = '1440p',
  UHD_4K = '2160p'
}

export const DEFAULT_MOVIE_RESOLUTION = MovieResolution.UHD_4K;

/**
 * Validate a movie resolution, e.g. from a saved file: unknown or missing ones give the default
 */
export function parseMovieResolution(value: unknown): MovieResolution {
  return Object.values(MovieResolution).find((resolution) => resolution === value)
    ?? DEFAULT_MOVIE_RESOLUTION;
}

/**
 * A settings class, which is a singleton pattern.
 * 
 */
export class GlobalSettings {
  /** Whether the canvas is currently scaled up for an export (runtime state) */
  isScaled: boolean = false;
  /** The scale factor of the running export; 1 when not exporting (runtime state) */
  exportScaleFactor: number = 1;
  canvasSize: Point;
  backgroundColor: string;
  borderColor: string = "#000000";
  /** The requested scale factor for image exports. See `exportScaleFactor` for the one in use. */
  imageScaleFactor: number;
  disablePBC: boolean = false;
  interpolationMode: InterpolationMode = InterpolationMode.LINEAR;
  /** The resolution movies are scaled to, independent of `imageScaleFactor` */
  movieResolution: MovieResolution = DEFAULT_MOVIE_RESOLUTION;

  static #instance: GlobalSettings;

  private constructor(
    canvasSize: Point = new Point(825, 445),
    backgroundColor: string = "#FFFFFF",
    imageScaleFactor: number = 10
  ) {
    this.canvasSize = canvasSize;
    this.backgroundColor = backgroundColor;
    this.imageScaleFactor = imageScaleFactor;
  }

  /**
   * The static getter that controls access to the singleton instance.
   *
   * This implementation allows you to extend the Singleton class while
   * keeping just one instance of each subclass around.
   */
  public static get instance(): GlobalSettings {
    if (!GlobalSettings.#instance) {
      GlobalSettings.#instance = new GlobalSettings();
    }

    return GlobalSettings.#instance;
  }

  static fromJSON(json: any): GlobalSettings {
    GlobalSettings.#instance = new GlobalSettings(
      new Point(json.canvasSize.x, json.canvasSize.y),
      json.backgroundColor,
      json.imageScaleFactor
    );
    if ("disablePBC" in json) {
      GlobalSettings.#instance.disablePBC = json.disablePBC;
    }
    if ("interpolationMode" in json) {
      GlobalSettings.#instance.interpolationMode = json.interpolationMode as InterpolationMode;
    }
    GlobalSettings.#instance.movieResolution = parseMovieResolution(json.movieResolution);
    return GlobalSettings.#instance;
  }
}
