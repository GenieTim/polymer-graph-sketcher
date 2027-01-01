import {
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_PRESETS,
  type ExportFormat,
  type ExportOptions,
} from "../services/ExportService";

const STORAGE_KEY = "polymer-graph-sketcher-export";

/** The id of the size that is not one of the presets */
export const CUSTOM_PRESET = "custom";

/** What the user chose for exporting images */
export interface ExportPreferences {
  format: ExportFormat;
  transparentBackground: boolean;
  includeBorder: boolean;
  /** The id of a preset, or `CUSTOM_PRESET` */
  preset: string;
  custom: { unit: "px" | "mm"; width: number; dpi: number };
}

function createDefaults(): ExportPreferences {
  const { format, transparentBackground, includeBorder } = DEFAULT_EXPORT_OPTIONS;
  return {
    format,
    transparentBackground,
    includeBorder,
    preset: "double-300",
    custom: { unit: "mm", width: 120, dpi: 300 },
  };
}

/**
 * Get what was chosen last; the defaults for whatever is missing or invalid
 */
export function loadExportPreferences(): ExportPreferences {
  const defaults = createDefaults();
  let stored: any;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
  } catch {
    return defaults;
  }
  const choose = <T>(isValid: boolean, value: T, fallback: T): T => (isValid ? value : fallback);
  const chooseBoolean = (value: any, fallback: boolean) =>
    choose(typeof value === "boolean", value, fallback);
  const choosePositive = (value: any, fallback: number) =>
    choose(Number.isFinite(value) && value > 0, value, fallback);
  const { custom } = defaults;
  return {
    format: choose(["png", "svg"].includes(stored?.format), stored?.format, defaults.format),
    transparentBackground: chooseBoolean(stored?.transparentBackground, defaults.transparentBackground),
    includeBorder: chooseBoolean(stored?.includeBorder, defaults.includeBorder),
    preset: choose(
      [CUSTOM_PRESET, ...EXPORT_PRESETS.map(({ id }) => id)].includes(stored?.preset),
      stored?.preset,
      defaults.preset
    ),
    custom: {
      unit: choose(["px", "mm"].includes(stored?.custom?.unit), stored?.custom?.unit, custom.unit),
      width: choosePositive(stored?.custom?.width, custom.width),
      dpi: choosePositive(stored?.custom?.dpi, custom.dpi),
    },
  };
}

export function saveExportPreferences(preferences: ExportPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    console.warn("Could not remember the export settings:", error);
  }
}

export function toExportOptions(
  { preset, custom, format, transparentBackground, includeBorder }: ExportPreferences
): ExportOptions {
  // Vector graphics have no resolution, so that an invalid one does not matter (nor is it shown)
  const dpi = format === "svg" && !(custom.dpi > 0) ? createDefaults().custom.dpi : custom.dpi;
  const size =
    EXPORT_PRESETS.find(({ id }) => id === preset)?.size ??
    (custom.unit === "mm"
      ? { unit: custom.unit, width: custom.width, dpi }
      : { unit: custom.unit, width: custom.width });
  return { format, transparentBackground, includeBorder, size };
}
