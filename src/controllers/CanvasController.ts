import type { Application } from "../core/Application";
import { Container } from "../core/Container";
import type { CanvasFacade } from "../facades/CanvasFacade";
import { getClickModifiers } from "../interaction-modes/InteractionMode";
import type { InteractionMode } from "../interaction-modes/InteractionMode";
import type { InteractionModeFactory } from "../interaction-modes/ModeFactory";
import { Graph, Node, Point, Vector2d } from "../models";
import type { Selectable, SelectionService } from "../services/SelectionService";
import { createGuideDrawables, snapPoint } from "../services/SnappingService";
import type { ViewportService } from "../services/ViewportService";
import { GlobalSettings } from "../utils/GlobalSettings";
import { getBoxSize, moveTogether } from "../utils/PeriodicBoundaryConditions";
import {
  ActionManager,
  CompositeAction,
  MoveNodesAction,
  SelectNodesAction,
} from "../actions";

/** How far the mouse must move, in pixels on the screen, for a click to become a drag */
const DRAG_THRESHOLD = 3;

/**
 * The mouse button being held down on the canvas
 */
interface Press {
  /** Where the button was pressed, in pixels on the screen */
  clientStart: Point;
  /** The same in canvas coordinates */
  start: Point;
  /** The node below the mouse when the button was pressed */
  node: Node | null;
}

/**
 * The nodes being dragged, with what is needed to undo it
 */
interface NodeDrag {
  /** The node below the mouse, which is the one that snaps */
  grabbedNode: Node;
  nodes: Node[];
  originalPositions: Point[];
  originalSelection: Selectable[];
  newSelection: Selectable[];
  /** Where the mouse is, in canvas coordinates */
  point: Point;
  /** Lines that show what the grabbed node is aligned with */
  guides: [Point, Point][];
}

/**
 * Controller for canvas-related events
 * Handles mouse interactions with the canvas
 */
export class CanvasController {
  private canvas: HTMLCanvasElement;
  private press: Press | null = null;
  private nodeDrag: NodeDrag | null = null;
  /** Whether the mouse moved far enough since it was pressed to not be a click anymore */
  private hasDragged = false;
  private unsubscribe: (() => void) | null = null;

  constructor(private container: Container) {
    this.canvas = container.get<CanvasFacade>("canvas").canvas;
  }

  /**
   * Attach event listeners to the canvas
   */
  attachEventListeners(): void {
    this.canvas.addEventListener("click", this.handleClick);
    this.canvas.addEventListener("mouseleave", this.handleMouseLeave);
    window.addEventListener("mousedown", this.handleMouseDown);
    window.addEventListener("mousemove", this.handleMouseMove);
    window.addEventListener("mouseup", this.handleMouseUp);
    window.addEventListener("contextmenu", this.handleContextMenu);
    window.addEventListener("keydown", this.handleModifierKey);
    window.addEventListener("keyup", this.handleModifierKey);
    this.unsubscribe = this.container
      .get<InteractionModeFactory>("modeFactory")
      .changes.subscribe(this.handleModeChange);
    this.updateCursor();
  }

  /**
   * Detach all event listeners
   */
  detachEventListeners(): void {
    this.canvas.removeEventListener("click", this.handleClick);
    this.canvas.removeEventListener("mouseleave", this.handleMouseLeave);
    window.removeEventListener("mousedown", this.handleMouseDown);
    window.removeEventListener("mousemove", this.handleMouseMove);
    window.removeEventListener("mouseup", this.handleMouseUp);
    window.removeEventListener("contextmenu", this.handleContextMenu);
    window.removeEventListener("keydown", this.handleModifierKey);
    window.removeEventListener("keyup", this.handleModifierKey);
    this.unsubscribe?.();
  }

  private get currentMode(): InteractionMode | null {
    return this.container.get<InteractionModeFactory>("modeFactory").getCurrentMode();
  }

  private get canvasFacade(): CanvasFacade {
    return this.container.get<CanvasFacade>("canvas");
  }

  private getCanvasPoint(event: MouseEvent): Point {
    return this.canvasFacade.clientToCanvasCoordinates(event.clientX, event.clientY);
  }

  private render(): void {
    const guides = this.nodeDrag?.guides ?? [];
    this.container
      .get<Application>("app")
      .render(undefined, createGuideDrawables(guides, this.canvasFacade.getPixelSize()));
  }

  private handleModeChange = (): void => {
    if (!GlobalSettings.instance.isScaled) {
      this.render(); // without the highlights and previews of the previous mode
    }
    this.updateCursor();
  };

  private updateCursor = (): void => {
    const cursor = this.currentMode?.getCursor?.() ?? "";
    if (this.container.has("viewport")) {
      // It has a cursor of its own while panning
      this.container.get<ViewportService>("viewport").setToolCursor(cursor);
    } else {
      this.canvas.style.cursor = cursor;
    }
  };

  /**
   * Handle canvas click events
   */
  private handleClick = (event: MouseEvent): void => {
    // The browser also fires a click at the end of a drag
    if (this.hasDragged || GlobalSettings.instance.isScaled) {
      this.hasDragged = false;
      return;
    }

    const mode = this.currentMode;
    const args = [
      this.getCanvasPoint(event),
      this.container.get<ActionManager>("actionManager"),
      getClickModifiers(event),
    ] as const;
    // `detail` counts clicks that quickly follow each other in the same place
    if (event.detail >= 2 && mode?.onDoubleClick) {
      mode.onDoubleClick(...args);
    } else {
      mode?.onCanvasClick(...args);
    }
    this.updateCursor();
  };

  /**
   * Handle mouse down events
   */
  private handleMouseDown = (event: MouseEvent): void => {
    this.hasDragged = false;
    if (
      event.target !== this.canvas ||
      event.button !== 0 ||
      GlobalSettings.instance.isScaled // an export is running
    ) {
      return;
    }

    const point = this.getCanvasPoint(event);
    this.press = {
      clientStart: new Point(event.clientX, event.clientY),
      start: point,
      node: this.currentMode?.handlesDragOnNodes
        ? null
        : this.container
            .get<Graph>("graph")
            .findNodeByCoordinates(point.x, point.y, this.canvasFacade.getPixelSize()),
    };
    this.currentMode?.onMouseDown?.(event);
  };

  /**
   * Handle mouse move events (for dragging)
   */
  private handleMouseMove = (event: MouseEvent): void => {
    if (GlobalSettings.instance.isScaled) {
      return;
    }

    if (
      this.press &&
      !this.hasDragged &&
      Math.hypot(
        event.clientX - this.press.clientStart.x,
        event.clientY - this.press.clientStart.y
      ) > DRAG_THRESHOLD
    ) {
      if (this.press.node) {
        this.startNodeDrag(this.press.node, this.press.start);
        this.hasDragged = true;
      } else {
        // In modes that do not handle dragging, it still is a click
        this.hasDragged = Boolean(this.currentMode?.onMouseDown);
      }
    }

    // Let the mode handle mouse move and check if it needs a render
    let needsRender = Boolean(this.currentMode?.onMouseMove?.(event));
    if (this.press && this.nodeDrag) {
      this.nodeDrag.point = this.getCanvasPoint(event);
      this.moveDraggedNodes(this.press, this.nodeDrag, event.altKey);
      needsRender = true;
    }
    if (needsRender) {
      this.render();
    }
    this.updateCursor();
  };

  private handleMouseLeave = (): void => {
    if (!GlobalSettings.instance.isScaled && this.currentMode?.onMouseLeave?.()) {
      this.render();
    }
  };

  /**
   * Start dragging the selection, or only the given node if it is not part of it
   */
  private startNodeDrag(node: Node, point: Point): void {
    const selection = this.container.get<SelectionService>("selection");
    const originalSelection = selection.getSelectedItems();
    if (!selection.hasItem(node)) {
      selection.setItem(node);
    }
    const nodes = selection.getItemsOfClass(Node);
    this.nodeDrag = {
      grabbedNode: node,
      nodes,
      originalPositions: nodes.map(({ coordinates }) => new Point(coordinates.x, coordinates.y)),
      originalSelection,
      newSelection: selection.getSelectedItems(),
      point,
      guides: [],
    };
  }

  /**
   * Let the dragged nodes follow the mouse, all by the same distance
   *
   * @param ignoresSnapping - Whether snapping is switched off at the moment
   */
  private moveDraggedNodes(press: Press, drag: NodeDrag, ignoresSnapping: boolean): void {
    const { grabbedNode, nodes, originalPositions } = drag;
    const grabbedIndex = nodes.indexOf(grabbedNode);
    const displacement = new Vector2d(
      drag.point.x - press.start.x,
      drag.point.y - press.start.y
    );

    let positions = moveTogether(originalPositions, displacement, getBoxSize());
    const target = positions[grabbedIndex];
    const { point, guides } = snapPoint(target, this.container.get<Graph>("graph"), {
      pixelSize: this.canvasFacade.getPixelSize(),
      excluded: nodes,
      disabled: ignoresSnapping,
    });
    if (point.x !== target.x || point.y !== target.y) {
      const correction = new Vector2d(point.x - target.x, point.y - target.y);
      positions = moveTogether(positions, correction, getBoxSize());
    }
    drag.guides = guides;

    nodes.forEach((node, i) => {
      node.coordinates.x = positions[i].x;
      node.coordinates.y = positions[i].y;
    });
  }

  /**
   * Handle mouse up events
   */
  private handleMouseUp = (event: MouseEvent): void => {
    if (event.button !== 0 || !this.press) {
      return;
    }

    const nodeDrag = this.nodeDrag;
    this.press = null;
    this.nodeDrag = null;

    if (nodeDrag) {
      this.finishNodeDrag(nodeDrag);
    } else if (this.hasDragged) {
      this.currentMode?.onMouseUp?.(event);
    } else {
      // The click event follows
      this.currentMode?.onDragCancel?.();
    }
  };

  /**
   * Make a drag undoable, together with the change of the selection it started with
   */
  private finishNodeDrag({
    nodes,
    originalPositions,
    originalSelection,
    newSelection,
  }: NodeDrag): void {
    const graph = this.container.get<Graph>("graph");
    const selection = this.container.get<SelectionService>("selection");
    if (!nodes.every((node) => graph.hasItem(node))) {
      // Deleted while dragging, e.g. by undoing their creation with the keyboard
      selection.setSelectedItems(newSelection.filter((item) => graph.hasItem(item)));
      this.render();
      return;
    }

    const newPositions = nodes.map(
      ({ coordinates }) => new Point(coordinates.x, coordinates.y)
    );
    const move = new MoveNodesAction(nodes, originalPositions, newPositions);

    // The changes were already applied while dragging: take them back, such that the
    // action manager can do them
    move.undo();
    selection.setSelectedItems(originalSelection);

    const actions = [new SelectNodesAction(newSelection, true), move].filter((action) =>
      action.hasEffect()
    );
    if (actions.length > 0) {
      this.container
        .get<ActionManager>("actionManager")
        .addAction(new CompositeAction(actions));
    } else {
      this.render(); // without the guides
    }
  }

  /**
   * On macOS, a click with Ctrl opens the context menu, and no mouse up event may follow
   */
  private handleContextMenu = (): void => {
    if (this.press && !this.hasDragged) {
      this.press = null;
      this.currentMode?.onDragCancel?.();
    }
  };

  /**
   * Let previews follow the modifier keys also while the mouse is not moving
   */
  private handleModifierKey = (event: KeyboardEvent): void => {
    if (GlobalSettings.instance.isScaled || !["Shift", "Alt"].includes(event.key)) {
      return;
    }
    let needsRender = Boolean(this.currentMode?.onModifiersChange?.(getClickModifiers(event)));
    if (event.key === "Alt" && this.press && this.nodeDrag) {
      event.preventDefault(); // some browsers open their menu
      this.moveDraggedNodes(this.press, this.nodeDrag, event.altKey);
      needsRender = true;
    }
    if (needsRender) {
      this.render();
    }
  };
}
