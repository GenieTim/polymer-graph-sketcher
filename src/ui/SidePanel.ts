import type { Container } from "../core/Container";
import type { CommandRegistry } from "../core/CommandRegistry";
import { getRequiredElement } from "./dom";

const SECTIONS = ["properties", "generate", "tools"] as const;
export type PanelSection = (typeof SECTIONS)[number];

/** Below, the panel would leave too little space for the canvas */
const WIDE_WINDOW = "(min-width: 900px)";

/**
 * The panel next to the canvas: its tabs, and whether it is shown
 */
export class SidePanel {
  private open = true;

  constructor(private container: Container) {}

  attachEventListeners(): void {
    SECTIONS.forEach((section, i) => {
      const tab = this.getTab(section);
      tab.addEventListener("click", () => this.select(section));
      tab.addEventListener("keydown", (event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        const next = SECTIONS[(i + step + SECTIONS.length) % SECTIONS.length];
        this.select(next);
        this.getTab(next).focus();
      });
    });
    this.select("properties");

    const wideWindow = window.matchMedia?.(WIDE_WINDOW);
    wideWindow?.addEventListener?.("change", ({ matches }) => this.setOpen(matches));
    this.setOpen(wideWindow?.matches ?? true);
  }

  get isOpen(): boolean {
    return this.open;
  }

  setOpen(open: boolean): void {
    this.open = open;
    getRequiredElement("side-panel").hidden = !open;
    this.container.get<CommandRegistry>("commands").changes.notify();
  }

  /**
   * Show a section, and focus one of its elements
   */
  openSection(section: PanelSection, focusId?: string): void {
    this.setOpen(true);
    this.select(section);
    if (focusId) {
      const element = document.getElementById(focusId);
      element?.scrollIntoView?.({ block: "nearest" });
      element?.focus();
    }
  }

  private getTab(section: PanelSection): HTMLElement {
    return getRequiredElement(`${section}-tab`);
  }

  private select(selected: PanelSection): void {
    SECTIONS.forEach((section) => {
      const isSelected = section === selected;
      const tab = this.getTab(section);
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      getRequiredElement(`${section}-section`).hidden = !isSelected;
    });
  }
}
