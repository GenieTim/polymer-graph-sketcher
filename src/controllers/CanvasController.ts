import { Container } from "../core/Container";
import { Point, Vector2d } from "../models";
import { GlobalSettings } from "../utils/GlobalSettings";
import {
  getBoxSize,
  limitDisplacementToBox,
} from "../utils/PeriodicBoundaryConditions";
import { Node } from "../models";
import { MoveNodesAction } from "../actions";

/** How far the mouse must move, in pixels, for a click to become a drag */
const DRAG_THRESHOLD = 3;

/**
 * Controller for canvas-related events
 * Handles mouse interactions with the canvas
 */
export class CanvasController {
  private container: Container;
  private canvas: HTMLCanvasElement;
  private dragStart: Point | null = null;
  private draggedNodes: Node[] = [];
  private originalNodePositions: Point[] = [];
  private isDraggingNode = false;
  /** Whether the mouse moved far enough since it was pressed to not be a click anymore */
  private hasDragged = false;

  constructor(container: Container) {
    this.container = container;
    this.canvas = container.get<any>("canvas").canvas;
  }

  /**
   * Attach event listeners to the canvas
   */
  attachEventListeners(): void {
    this.canvas.addEventListener("click", this.handleClick.bind(this));
    window.addEventListener("mousedown", this.handleMouseDown.bind(this));
    window.addEventListener("mousemove", this.handleMouseMove.bind(this));
    window.addEventListener("mouseup", this.handleMouseUp.bind(this));
  }

  /**
   * Handle canvas click events
   */
  private handleClick(event: MouseEvent): void {
    // The browser also fires a click at the end of a drag
    if (this.hasDragged || GlobalSettings.instance.isScaled) {
      this.hasDragged = false;
      return;
    }

    const canvasFacade = this.container.get<any>("canvas");
    const point = canvasFacade.clientToCanvasCoordinates(
      event.clientX,
      event.clientY
    );

    const modeFactory = this.container.get<any>("modeFactory");
    const currentMode = modeFactory.getCurrentMode();
    const actionManager = this.container.get<any>("actionManager");

    if (currentMode) {
      currentMode.onCanvasClick(point, actionManager);
    }
  }

  /**
   * Handle mouse down events
   */
  private handleMouseDown(event: MouseEvent): void {
    this.hasDragged = false;
    if (
      event.target !== this.canvas ||
      event.button !== 0 ||
      GlobalSettings.instance.isScaled // an export is running
    ) {
      return;
    }

    this.dragStart = { x: event.clientX, y: event.clientY };

    const modeFactory = this.container.get<any>("modeFactory");
    const currentMode = modeFactory.getCurrentMode();

    // First check if we're clicking on a node
    const canvasFacade = this.container.get<any>("canvas");
    const point = canvasFacade.clientToCanvasCoordinates(
      event.clientX,
      event.clientY
    );
    const graph = this.container.get<any>("graph");
    const nodeAtPoint = graph.findNodeByCoordinates(point.x, point.y);

    if (currentMode && currentMode.onMouseDown) {
      // Let the mode handle the event
      currentMode.onMouseDown(event);

      // If we clicked on a node, also prepare for potential dragging
      if (nodeAtPoint) {
        const selection = this.container.get<any>("selection");
        this.draggedNodes = selection.getItemsOfClass(Node);
        this.originalNodePositions = this.draggedNodes.map(
          (node) => new Point(node.coordinates.x, node.coordinates.y)
        );
        this.isDraggingNode = true;
      } else {
        this.isDraggingNode = false;
      }
    } else {
      // Default behavior when no mode handles mouse down
      if (nodeAtPoint) {
        // Store the original positions of selected nodes for undo functionality
        const selection = this.container.get<any>("selection");
        this.draggedNodes = selection.getItemsOfClass(Node);
        this.originalNodePositions = this.draggedNodes.map(
          (node) => new Point(node.coordinates.x, node.coordinates.y)
        );
        this.isDraggingNode = true;
      } else {
        this.isDraggingNode = false;
      }
    }
  }

  /**
   * Handle mouse move events (for dragging)
   */
  private handleMouseMove(event: MouseEvent): void {
    if (GlobalSettings.instance.isScaled) {
      return;
    }

    if (
      this.dragStart &&
      !this.hasDragged &&
      Math.hypot(
        event.clientX - this.dragStart.x,
        event.clientY - this.dragStart.y
      ) > DRAG_THRESHOLD
    ) {
      const mode = this.container.get<any>("modeFactory").getCurrentMode();
      this.hasDragged =
        this.draggedNodes.length > 0 || Boolean(mode && mode.onMouseDown);
    }

    const modeFactory = this.container.get<any>("modeFactory");
    const currentMode = modeFactory.getCurrentMode();
    const app = this.container.get<any>("app");

    // Let the mode handle mouse move and check if it needs a render
    if (currentMode && currentMode.onMouseMove) {
      const needsRender = currentMode.onMouseMove(event);
      if (needsRender) {
        app.render();
      }
    }

    if (!this.dragStart) {
      return;
    }

    // If we're dragging a node, handle it regardless of mode
    if (this.isDraggingNode && this.hasDragged) {
      const dx = event.clientX - this.dragStart.x;
      const dy = event.clientY - this.dragStart.y;

      const selection = this.container.get<any>("selection");
      const settings = GlobalSettings.instance;

      if (settings.disablePBC) {
        // Stop the selection as a whole at the edges of the canvas
        const nodes: Node[] = selection.getItemsOfClass(Node);
        const displacement = limitDisplacementToBox(
          nodes.map((node) => node.coordinates),
          new Vector2d(dx, dy),
          getBoxSize()
        );
        nodes.forEach((node) => {
          node.coordinates.x += displacement.x;
          node.coordinates.y += displacement.y;
        });

        // Only count the distance moved, so that the nodes stay below the mouse
        // when it returns from beyond the edge
        this.dragStart = {
          x: this.dragStart.x + displacement.x,
          y: this.dragStart.y + displacement.y,
        };
        app.render();
        return;
      }

      selection.getItemsOfClass(Node).forEach((node: Node) => {
        node.coordinates.x += dx;
        node.coordinates.y += dy;

        // Wrap around boundaries (PBC - Periodic Boundary Conditions)
        if (node.coordinates.x < 0) {
          node.coordinates.x += settings.canvasSize.x;
        }
        if (node.coordinates.x >= settings.canvasSize.x) {
          node.coordinates.x -= settings.canvasSize.x;
        }
        if (node.coordinates.y < 0) {
          node.coordinates.y += settings.canvasSize.y;
        }
        if (node.coordinates.y >= settings.canvasSize.y) {
          node.coordinates.y -= settings.canvasSize.y;
        }
      });

      this.dragStart = { x: event.clientX, y: event.clientY };
      app.render();
      return;
    }
  }

  /**
   * Handle mouse up events
   */
  private handleMouseUp(event: MouseEvent): void {
    const modeFactory = this.container.get<any>("modeFactory");
    const currentMode = modeFactory.getCurrentMode();

    // If we were dragging nodes, handle that first
    if (this.dragStart && this.isDraggingNode && this.draggedNodes.length > 0) {
      // Create an action for the move operation if nodes were dragged
      const newPositions = this.draggedNodes.map(
        (node) => new Point(node.coordinates.x, node.coordinates.y)
      );

      // Check if any node actually moved
      const hasMoved = this.originalNodePositions.some(
        (origPos, index) =>
          origPos.x !== newPositions[index].x ||
          origPos.y !== newPositions[index].y
      );

      if (hasMoved) {
        const actionManager = this.container.get<any>("actionManager");
        const moveAction = new MoveNodesAction(
          this.draggedNodes,
          this.originalNodePositions,
          newPositions
        );

        // Undo the changes first (they were already applied during dragging)
        moveAction.undo();
        // Then add the action to the action manager (which will redo them)
        actionManager.addAction(moveAction);
      }
    } else if (currentMode && currentMode.onMouseUp) {
      // Otherwise, let the mode handle the mouse up event
      currentMode.onMouseUp(event);
    }

    this.dragStart = null;
    this.draggedNodes = [];
    this.originalNodePositions = [];
    this.isDraggingNode = false;
  }

  /**
   * Detach all event listeners
   */
  detachEventListeners(): void {
    this.canvas.removeEventListener("click", this.handleClick.bind(this));
    window.removeEventListener("mousedown", this.handleMouseDown.bind(this));
    window.removeEventListener("mousemove", this.handleMouseMove.bind(this));
    window.removeEventListener("mouseup", this.handleMouseUp.bind(this));
  }
}
