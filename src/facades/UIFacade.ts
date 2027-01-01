import { InterpolationMode, type GlobalSettings } from "../utils/GlobalSettings";

/**
 * Facade for UI operations
 * Centralizes DOM element access and UI updates
 */
export class UIFacade {
  private elements = new Map<string, HTMLElement>();

  /**
   * Get a cached element
   */
  getElement<T extends HTMLElement>(id: string): T | null {
    const element = this.elements.get(id);
    if (!element) {
      // Try to find it if not cached
      const found = document.getElementById(id);
      if (found) {
        this.elements.set(id, found);
        return found as T;
      }
      return null;
    }
    return element as T;
  }

  /**
   * Get value from an input element
   */
  getInputValue(id: string): string {
    const element = this.getElement<HTMLInputElement>(id);
    return element?.value || "";
  }

  /**
   * Get numeric value from an input element
   */
  getInputValueAsNumber(id: string): number {
    const element = this.getElement<HTMLInputElement>(id);
    return element?.valueAsNumber || 0;
  }

  /**
   * Get checked state from a checkbox
   */
  getInputChecked(id: string): boolean {
    const element = this.getElement<HTMLInputElement>(id);
    return element?.checked || false;
  }

  /**
   * Set value on an element
   */
  setValue(id: string, value: string | number): void {
    const element = this.getElement<HTMLInputElement>(id);
    if (element) {
      element.value = String(value);
    }
  }

  /**
   * Update graph statistics display
   */
  updateGraphStats(nodes: number, edges: number, arrows?: number): void {
    const element = this.getElement("graph-stats");
    if (element) {
      const count = (number: number, singular: string) =>
        `${number} ${singular}${number === 1 ? "" : "s"}`;
      element.textContent = [
        count(nodes, "node"),
        count(edges, "edge"),
        ...(arrows ? [count(arrows, "arrow")] : []),
      ].join(" · ");
    }
  }

  /**
   * Update canvas size display and input fields
   */
  updateCanvasSizeUI(width: number, height: number): void {
    // Update input fields
    this.setValue("canvasWidth", width);
    this.setValue("canvasHeight", height);

    // Update canvas size display
    const canvasSizeDisplay = document.getElementById("canvas-size");
    if (canvasSizeDisplay) {
      canvasSizeDisplay.textContent = `${width} × ${height}`;
    }
  }

  /**
   * Update the inputs that reflect persisted settings, except for those that the
   * `PropertiesController` is responsible for
   */
  updateSettingsUI(settings: GlobalSettings): void {
    this.updateCanvasSizeUI(settings.canvasSize.x, settings.canvasSize.y);
    this.setValue("movieResolution", settings.movieResolution);
    // Cubic and Catmull-Rom give identical curves, so that only one of them is offered
    this.setValue(
      "interpolationMode",
      settings.interpolationMode === InterpolationMode.CATMULL_ROM
        ? InterpolationMode.CUBIC
        : settings.interpolationMode
    );
  }

  /**
   * The interpolation mode only matters when interpolating at all
   */
  updateInterpolationModeAvailability(): void {
    const select = this.getElement<HTMLSelectElement>("interpolationMode");
    if (select) {
      select.disabled = !this.getInputChecked("stopMotionInterpolate");
    }
  }

  /**
   * Update movie recording status, also on top of the page while that is blocked
   */
  updateMovieStatus(message: string): void {
    const element = this.getElement("movieRecordingStatus");
    if (element) {
      element.textContent = message;
      element.style.display = message ? "" : "none";
    }
    this.setTextContent("blocker-message", message);
  }

  /**
   * Update stop-motion indicator
   */
  updateStopMotionIndicator(message: string): void {
    const element = this.getElement("stopMotionIndicator");
    if (element) {
      element.textContent = message;
    }
  }

  /**
   * Set text content of an element
   */
  setTextContent(id: string, text: string): void {
    const element = this.getElement(id);
    if (element) {
      element.textContent = text;
    }
  }
}
