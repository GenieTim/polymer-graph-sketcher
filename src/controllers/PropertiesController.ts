import { Container } from "../core/Container";
import { ActionManager, CompositeAction, PropertyUpdateAction } from "../actions";
import type { Graph } from "../models";
import type { SelectionService } from "../services";
import type { EffectiveSelection } from "../services/SelectionService";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import { TOOLS } from "../ui/tools";
import { Colour, GlobalSettings, parseStyleValue, type DefaultStyle } from "../utils";

/** The kinds of items with a style */
type ItemKind = keyof DefaultStyle;

/** Something whose properties are shown in the fields */
type Target = Record<string, any>;

interface Field {
  inputId: string;
  /** What the property belongs to; `canvas` for the settings of the canvas */
  kind: ItemKind | "canvas";
  property: string;
}

const FIELDS: readonly Field[] = [
  { inputId: "vertexRadius", kind: "vertex", property: "radius" },
  { inputId: "vertexStrokeWidth", kind: "vertex", property: "strokeWidth" },
  { inputId: "nodeFillColor", kind: "vertex", property: "fillColor" },
  { inputId: "nodeColor", kind: "vertex", property: "strokeColor" },
  { inputId: "edgeColor", kind: "edge", property: "color" },
  { inputId: "lineWidth", kind: "edge", property: "weight" },
  { inputId: "arrowColor", kind: "arrow", property: "color" },
  { inputId: "arrowWidth", kind: "arrow", property: "width" },
  { inputId: "arrowHeadAtStart", kind: "arrow", property: "headAtStart" },
  { inputId: "arrowHeadAtEnd", kind: "arrow", property: "headAtEnd" },
  { inputId: "backgroundColor", kind: "canvas", property: "backgroundColor" },
  { inputId: "borderColor", kind: "canvas", property: "borderColor" },
  { inputId: "disablePBC", kind: "canvas", property: "disablePBC" },
];

/** The elements containing the fields of each kind, and the names of the items */
const SECTIONS: Record<ItemKind, { id: string; singular: string; plural: string }> = {
  vertex: { id: "vertexStyleFields", singular: "vertex", plural: "vertices" },
  edge: { id: "edgeStyleFields", singular: "edge", plural: "edges" },
  arrow: { id: "arrowStyleFields", singular: "arrow", plural: "arrows" },
};
const KINDS = Object.keys(SECTIONS) as ItemKind[];

/**
 * Shown by colour inputs for different colours. Unlikely to be chosen by the user, as
 * choosing the shown colour again would not trigger an event.
 */
const MIXED_COLOUR = "#7f7f7e";

/** Avoids showing rounding errors, e.g. after scaling the graph */
const SHOWN_DECIMALS = 4;

const hasItems = (items: Record<ItemKind, Target[]>): boolean =>
  Object.values(items).some((list) => list.length > 0);

/**
 * Controller for the fields with properties: they show and change the style of the selected
 * items. For the kinds of items that the current tool draws, they show and change the style
 * of new items instead, unless such items are selected.
 */
export class PropertiesController {
  private inputs = new Map<Field, HTMLInputElement>();
  private mixedMarkers = new Map<Field, HTMLElement>();
  /** What a number that is being typed is meant for, even if the selection changes meanwhile */
  private typing: { field: Field; targets: Target[] } | null = null;

  constructor(private container: Container) {}

  /**
   * Attach event listeners to the fields, and keep them up to date from now on
   */
  attachEventListeners(): void {
    FIELDS.forEach((field) => {
      const input = document.getElementById(field.inputId) as HTMLInputElement | null;
      if (!input) return;
      this.inputs.set(field, input);
      input.addEventListener("change", () => this.applyInput(field, input));
      if (input.type === "number") {
        input.addEventListener("input", () => {
          if (this.typing?.field !== field) {
            this.typing = { field, targets: this.getEditedTargets(field) };
          }
        });
        input.addEventListener("blur", () => {
          this.typing = null;
          this.update();
        });
      } else if (input.type === "color") {
        this.mixedMarkers.set(field, this.createMixedMarker(input));
      }
    });
    document
      .getElementById("useAsDefaultButton")
      ?.addEventListener("click", () => this.useAsDefault());

    this.container.get<ActionManager>("actionManager").changes.subscribe(() => this.update());
    this.modeFactory.changes.subscribe(() => this.update());
    this.update();
  }

  /**
   * Show the current state. Happens by itself after every action, including undo and redo.
   */
  update(): void {
    if (this.settings.isScaled) {
      return; // the graph is temporarily scaled for an export
    }
    const items = this.getSelectedItems();
    const isAnySelected = hasItems(items);

    this.updateSummary(items, isAnySelected);
    document
      .getElementById("useAsDefaultButton")
      ?.toggleAttribute("hidden", !isAnySelected);
    document.getElementById("canvasFields")?.toggleAttribute("hidden", isAnySelected);
    KINDS.forEach((kind) => {
      this.updateSection(kind, items[kind].length);
      const isDisabled = !this.isEditable(kind, items);
      document.getElementById(SECTIONS[kind].id)?.toggleAttribute("disabled", isDisabled);
      if (isDisabled && this.typing?.field.kind === kind) {
        this.typing = null; // disabled inputs do not reliably fire events anymore
      }
    });
    this.inputs.forEach((input, field) => {
      if (this.typing?.field !== field) {
        this.showValue(field, input, this.getTargets(field, items));
      }
    });
  }

  private get settings(): GlobalSettings {
    return this.container.get<GlobalSettings>("settings");
  }

  private get modeFactory(): InteractionModeFactory {
    return this.container.get<InteractionModeFactory>("modeFactory");
  }

  /** Whether the current tool draws items of this kind */
  private isDrawing(kind: ItemKind): boolean {
    return TOOLS.some(
      ({ mode, creates }) => creates.includes(kind) && this.modeFactory.isCurrent(mode)
    );
  }

  /** Whether there is anything that the fields of this kind could change */
  private isEditable(kind: ItemKind, items: Record<ItemKind, Target[]>): boolean {
    return items[kind].length > 0 || !hasItems(items) || this.isDrawing(kind);
  }

  /**
   * Show the fields of a kind only if they matter, and tell what they change
   */
  private updateSection(kind: ItemKind, selectedCount: number): void {
    const { id, singular, plural } = SECTIONS[kind];
    const section = document.getElementById(id);
    section?.toggleAttribute("hidden", selectedCount === 0 && !this.isDrawing(kind));
    const title = section?.querySelector("legend");
    if (title) {
      title.textContent =
        selectedCount > 0 ? `Selected ${selectedCount === 1 ? singular : plural}` : `New ${plural}`;
    }
  }

  private getSelectedItems(): Record<ItemKind, Target[]> {
    const { nodes, edges, arrows }: EffectiveSelection = this.container
      .get<SelectionService>("selection")
      .getEffectiveItems(this.container.get<Graph>("graph"));
    return { vertex: nodes, edge: edges, arrow: arrows };
  }

  /**
   * Get what a field shows: the selected items or, without any, the defaults
   */
  private getTargets({ kind }: Field, items: Record<ItemKind, Target[]>): Target[] {
    if (kind === "canvas") {
      return [this.settings];
    }
    return items[kind].length > 0 ? items[kind] : [this.settings.defaultStyle[kind]];
  }

  /**
   * Get what editing a field changes. The defaults are left alone while something else is
   * selected, unless the current tool uses them.
   */
  private getEditedTargets(field: Field): Target[] {
    const items = this.getSelectedItems();
    return field.kind === "canvas" || this.isEditable(field.kind, items)
      ? this.getTargets(field, items)
      : [];
  }

  /**
   * Apply what the user entered, unless it is invalid
   */
  private applyInput(field: Field, input: HTMLInputElement): void {
    const targets =
      this.typing?.field === field ? this.typing.targets : this.getEditedTargets(field);
    this.typing = null;

    if (targets.length > 0 && !this.settings.isScaled) {
      const value = parseStyleValue(this.readValue(input), this.getExample(field));
      if (value !== null) {
        this.container
          .get<ActionManager>("actionManager")
          .addAction(new PropertyUpdateAction(targets, { [field.property]: value }));
      }
    }
    // Needed if there was no action: go back to the actual value
    this.update();
  }

  /** A valid value of the property */
  private getExample(field: Field): unknown {
    const source: Target =
      field.kind === "canvas" ? this.settings : this.settings.defaultStyle[field.kind];
    return source[field.property];
  }

  private readValue(input: HTMLInputElement): unknown {
    switch (input.type) {
      case "checkbox":
        return input.checked;
      case "number":
        return parseFloat(input.value);
      default:
        return input.value;
    }
  }

  private showValue(field: Field, input: HTMLInputElement, targets: Target[]): void {
    const value = this.getCommonValue(targets, field.property);
    const isMixed = value === undefined;

    if (input.type === "checkbox") {
      input.checked = value === true;
      input.indeterminate = isMixed;
    } else if (input.type === "number") {
      input.placeholder = isMixed ? "mixed" : "";
      this.setInputValue(input, isMixed ? "" : String(Number(Number(value).toFixed(SHOWN_DECIMALS))));
    } else {
      const colour = isMixed ? null : Colour.toOpaqueHex(String(value));
      input.toggleAttribute("data-mixed", colour === null);
      this.setInputValue(input, colour ?? MIXED_COLOUR);
      const marker = this.mixedMarkers.get(field);
      if (marker) {
        marker.hidden = colour !== null;
        // Files can contain colours that the input cannot show, such as names
        marker.textContent = isMixed ? "mixed" : String(value);
      }
    }
  }

  /** Avoids moving the cursor if nothing changes */
  private setInputValue(input: HTMLInputElement, value: string): void {
    if (input.value !== value) {
      input.value = value;
    }
  }

  /**
   * @returns undefined if the values differ
   */
  private getCommonValue(targets: Target[], property: string): unknown {
    const value = targets[0][property];
    return targets.every((target) => target[property] === value) ? value : undefined;
  }

  private createMixedMarker(input: HTMLInputElement): HTMLElement {
    const marker = document.createElement("span");
    marker.id = `${input.id}Mixed`;
    marker.className = "mixed-marker";
    marker.hidden = true;
    input.setAttribute("aria-describedby", marker.id);
    input.after(marker);
    return marker;
  }

  /**
   * Draw new items in the style of the selected ones from now on.
   * Properties in which the selected items differ are left as they are.
   */
  private useAsDefault(): void {
    const items = this.getSelectedItems();
    const actions = (Object.keys(items) as ItemKind[])
      .filter((kind) => items[kind].length > 0)
      .map((kind) => {
        const defaults: Target = this.settings.defaultStyle[kind];
        const changes: Target = {};
        Object.keys(defaults).forEach((property) => {
          const value = this.getCommonValue(items[kind], property);
          changes[property] = parseStyleValue(value, defaults[property]) ?? defaults[property];
        });
        return new PropertyUpdateAction([defaults], changes);
      })
      .filter((action) => action.hasEffect());
    if (actions.length > 0 && !this.settings.isScaled) {
      this.container.get<ActionManager>("actionManager").addAction(new CompositeAction(actions));
    }
  }

  private updateSummary(items: Record<ItemKind, Target[]>, isAnySelected: boolean): void {
    const summary = document.getElementById("selection-summary");
    if (!summary) return;

    const counts = KINDS.filter((kind) => items[kind].length > 0).map((kind) => {
      const { length } = items[kind];
      return `${length} ${length === 1 ? SECTIONS[kind].singular : SECTIONS[kind].plural}`;
    });
    const text = isAnySelected ? `${counts.join(", ")} selected` : "Nothing selected";
    if (summary.textContent !== text) {
      summary.textContent = text; // only if needed, as screen readers announce it
    }
  }
}
