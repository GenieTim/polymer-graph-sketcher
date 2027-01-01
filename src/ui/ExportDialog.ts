import type { Container } from "../core/Container";
import type { CommandRegistry } from "../core/CommandRegistry";
import {
  EXPORT_PRESETS,
  type ExportFormat,
  type ExportOptions,
  type ExportResult,
  type ExportService,
} from "../services/ExportService";
import { createElement, getRequiredElement } from "./dom";
import {
  CUSTOM_PRESET,
  loadExportPreferences,
  saveExportPreferences,
  toExportOptions,
  type ExportPreferences,
} from "./exportPreferences";
import { closeDialog, openDialog } from "./layers";
import { showToast } from "./toast";

const input = (id: string) => getRequiredElement<HTMLInputElement>(id);
const formatLength = (value: number) => String(Number(value.toFixed(1)));

/**
 * The dialog to export the drawing as image, and the shortcuts to copy it without the dialog
 */
export class ExportDialog {
  private dialog = getRequiredElement("exportDialog");
  private form = getRequiredElement<HTMLFormElement>("exportForm");

  constructor(private container: Container) {}

  attachEventListeners(): void {
    getRequiredElement("exportPreset").append(
      ...EXPORT_PRESETS.map(({ id, label }) => createElement("option", { value: id }, label)),
      createElement("option", { value: CUSTOM_PRESET }, "Custom")
    );
    this.form.addEventListener("input", () => this.update());
    this.form.addEventListener("change", () => this.update());
    this.form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.download();
    });
    input("exportCopyButton").addEventListener("click", () => {
      const preferences = this.read();
      saveExportPreferences(preferences);
      void this.copy(toExportOptions(preferences), () => closeDialog(this.dialog));
    });
    input("exportCiteButton").addEventListener("click", () =>
      this.container.get<CommandRegistry>("commands").execute("help.cite")
    );
  }

  open(): void {
    this.show(loadExportPreferences());
    this.update();
    openDialog(this.dialog);
  }

  /**
   * Copy the drawing with the settings that were used last. Call it directly from an event
   * handler, as browsers refuse to access the clipboard otherwise.
   */
  copyAs(format: ExportFormat): Promise<void> {
    return this.copy(toExportOptions({ ...loadExportPreferences(), format }));
  }

  private get exportService(): ExportService {
    return this.container.get<ExportService>("exportService");
  }

  private async copy(options: ExportOptions, onSuccess?: () => void): Promise<void> {
    const result = await this.exportService.copyToClipboard(options);
    this.report(result, `Copied as ${options.format.toUpperCase()}`, options, onSuccess);
  }

  private async download(): Promise<void> {
    const preferences = this.read();
    const options = toExportOptions(preferences);
    saveExportPreferences(preferences);
    const result = await this.exportService.download(options);
    this.report(result, `Exported as ${options.format.toUpperCase()}`, options, () =>
      closeDialog(this.dialog)
    );
  }

  private report(
    result: ExportResult,
    message: string,
    options: ExportOptions,
    onSuccess?: () => void
  ): void {
    if (result.success) {
      onSuccess?.();
      showToast(`${message} (${this.describeSize(options)})`);
    } else {
      showToast(result.message, "error");
    }
  }

  private describeSize(options: ExportOptions): string {
    const { width, height, physicalSize, dpi } = this.exportService.getSize(options);
    const pixels = `${width} × ${height} px`;
    if (!physicalSize) {
      return pixels;
    }
    const lengths = [physicalSize.width, physicalSize.height].map(formatLength).join(" × ") + " mm";
    return options.format === "png" ? `${pixels}, ${lengths} at ${Math.round(dpi!)} dpi` : lengths;
  }

  private show(preferences: ExportPreferences): void {
    const { format, preset, custom, transparentBackground, includeBorder } = preferences;
    input("exportFormatPng").checked = format === "png";
    input("exportFormatSvg").checked = format === "svg";
    input("exportPreset").value = preset;
    input("exportWidth").value = String(custom.width);
    input("exportUnit").value = custom.unit;
    input("exportDpi").value = String(custom.dpi);
    input("exportTransparent").checked = transparentBackground;
    input("exportBorder").checked = includeBorder;
  }

  private read(): ExportPreferences {
    return {
      format: input("exportFormatSvg").checked ? "svg" : "png",
      preset: input("exportPreset").value,
      custom: {
        unit: input("exportUnit").value === "px" ? "px" : "mm",
        width: parseFloat(input("exportWidth").value),
        dpi: parseFloat(input("exportDpi").value),
      },
      transparentBackground: input("exportTransparent").checked,
      includeBorder: input("exportBorder").checked,
    };
  }

  /**
   * Show the resulting size, and only the fields that matter
   */
  private update(): void {
    const preferences = this.read();
    const isCustom = preferences.preset === CUSTOM_PRESET;
    getRequiredElement("exportCustomSize").hidden = !isCustom;
    // Vector graphics have no resolution
    getRequiredElement("exportDpiField").hidden =
      preferences.custom.unit === "px" || preferences.format === "svg";

    let description: string;
    let isReduced = false;
    let isValid = true;
    try {
      const options = toExportOptions(preferences);
      isReduced = this.exportService.getSize(options).reduced;
      description = this.describeSize(options);
    } catch (error) {
      description = error instanceof Error ? error.message : String(error);
      isValid = false;
    }
    getRequiredElement("exportSize").textContent = description;
    getRequiredElement("exportSize").classList.toggle("text-danger", !isValid);
    getRequiredElement("exportReduced").hidden = !isReduced;
    ["exportCopyButton", "exportDownloadButton"].forEach((id) => {
      input(id).disabled = !isValid;
    });
  }
}
