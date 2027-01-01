import { ActionManager } from "../actions";
import { Point } from "../models";

import { Drawable } from "../rendering";

/**
 * Modifier keys held during a click
 */
export interface ClickModifiers {
  shift?: boolean;
  /** Cmd on macOS, Ctrl elsewhere */
  mod?: boolean;
  /** Switches snapping off */
  alt?: boolean;
}

export function getClickModifiers(event: MouseEvent | KeyboardEvent): ClickModifiers {
  return { shift: event.shiftKey, mod: event.ctrlKey || event.metaKey, alt: event.altKey };
}

/**
 * Whether a click with these modifiers extends the selection, instead of replacing it
 */
export function isAdditive(modifiers: ClickModifiers): boolean {
  return Boolean(modifiers.shift || modifiers.mod);
}

/**
 * Interface for interaction modes using the Strategy pattern
 * Each mode implements how the canvas responds to user interactions
 */
export interface InteractionMode {
  /** The name/identifier of this interaction mode */
  name: string;

  /**
   * Optional: whether the mode handles all drags itself. By default, those that start
   * on a node move it.
   */
  readonly handlesDragOnNodes?: boolean;

  /**
   * Handle canvas click events
   * @param point - The click coordinates
   * @param actionManager - The action manager for undo/redo support
   * @param modifiers - The modifier keys held during the click
   */
  onCanvasClick(
    point: Point,
    actionManager: ActionManager,
    modifiers?: ClickModifiers
  ): void;

  /**
   * Optional: Handle the second click of a double-click. Without this method, it is an
   * ordinary click. The first one was already handled by `onCanvasClick`.
   */
  onDoubleClick?(
    point: Point,
    actionManager: ActionManager,
    modifiers?: ClickModifiers
  ): void;

  /**
   * Optional: Handle mouse down events
   * @param event - The mouse event
   */
  onMouseDown?(event: MouseEvent): void;

  /**
   * Optional: Handle mouse move events
   * @param event - The mouse event
   * @returns true if render is needed, false otherwise
   */
  onMouseMove?(event: MouseEvent): boolean;

  /**
   * Optional: Handle the mouse leaving the canvas
   * @returns true if render is needed, false otherwise
   */
  onMouseLeave?(): boolean;

  /**
   * Optional: Get the cursor to show above the canvas, as CSS value
   */
  getCursor?(): string;

  /**
   * Optional: Handle the end of a drag, unless it moved nodes
   * @param event - The mouse event
   */
  onMouseUp?(event: MouseEvent): void;

  /**
   * Optional: Abort what was started by `onMouseDown`, as it was no drag
   */
  onDragCancel?(): void;

  /**
   * Optional: Handle modifier keys being pressed or released while the mouse is still
   * @returns true if render is needed, false otherwise
   */
  onModifiersChange?(modifiers: ClickModifiers): boolean;

  /**
   * Optional: Called when entering this mode
   */
  onEnter?(): void;

  /**
   * Optional: Called when leaving this mode
   */
  onExit?(): void;

  /**
   * Optional: Get temporary drawable elements for this mode
   * These are visual elements that should be rendered in normal view but not during exports
   * @returns Array of drawable elements
   */
  getTemporaryDrawables?(): Drawable[];
}
