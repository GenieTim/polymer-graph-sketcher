import { Point } from "../models/Point";
import { assignDefaultStyle, createDefaultStyle, type DefaultStyle } from "./DefaultStyle";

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
  disablePBC: boolean = false;
  interpolationMode: InterpolationMode = InterpolationMode.LINEAR;
  /** The resolution movies are scaled to */
  movieResolution: MovieResolution = DEFAULT_MOVIE_RESOLUTION;
  /** Whether vertices are placed on the corners of a grid, `gridSize` canvas units apart */
  snapToGrid: boolean = false;
  gridSize: number = 25;
  /** Whether vertices are aligned with other ones that are close to the same row or column */
  snapToVertices: boolean = false;
  /** The style of new items. Change its properties, but never replace the objects. */
  readonly defaultStyle: DefaultStyle = createDefaultStyle();

  static #instance: GlobalSettings;

  private constructor(
    canvasSize: Point = new Point(825, 445),
    backgroundColor: string = "#ffffff"
  ) {
    this.canvasSize = canvasSize;
    this.backgroundColor = backgroundColor;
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
      json.backgroundColor
    );
    if ("disablePBC" in json) {
      GlobalSettings.#instance.disablePBC = json.disablePBC;
    }
    if ("interpolationMode" in json) {
      GlobalSettings.#instance.interpolationMode = json.interpolationMode as InterpolationMode;
    }
    GlobalSettings.#instance.movieResolution = parseMovieResolution(json.movieResolution);
    assignDefaultStyle(GlobalSettings.#instance.defaultStyle, json.defaultStyle);
    return GlobalSettings.#instance;
  }
}
