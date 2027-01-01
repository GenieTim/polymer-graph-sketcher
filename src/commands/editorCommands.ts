import {
  Action,
  ActionManager,
  ClearSelectionAction,
  DeleteItemsAction,
  InvertSelectionAction,
  MoveNodesAction,
  SelectAllNodesAction,
  SelectNodesAction,
} from "../actions";
import type { Application } from "../core/Application";
import type { Command, CommandRegistry } from "../core/CommandRegistry";
import type { Container } from "../core/Container";
import { Arrow, Edge, Graph, Node, Point, Vector2d } from "../models";
import { ClipboardService } from "../services/ClipboardService";
import type { SelectionService } from "../services/SelectionService";
import { loadSnapSettings, updateSnapSettings } from "../services/SnappingService";
import { ViewportService } from "../services/ViewportService";
import type { GlobalSettings } from "../utils/GlobalSettings";
import { getBoxSize, moveTogether } from "../utils/PeriodicBoundaryConditions";

/** How far the arrow keys move the selection, in canvas units */
const NUDGE_DISTANCE = 1;
const LARGE_NUDGE_DISTANCE = 10;

const NUDGE_DIRECTIONS = [
  { name: "left", x: -1, y: 0 },
  { name: "right", x: 1, y: 0 },
  { name: "up", x: 0, y: -1 },
  { name: "down", x: 0, y: 1 },
];

/**
 * Register the commands for editing on the canvas: undo, zoom, copy and paste, snapping, ...
 * Also registers the services that they need, as "viewport" and "clipboard".
 */
export function registerEditorCommands(container: Container): void {
  const settings = container.get<GlobalSettings>("settings");
  const graph = container.get<Graph>("graph");
  const selection = container.get<SelectionService>("selection");
  const actionManager = container.get<ActionManager>("actionManager");
  const commands = container.get<CommandRegistry>("commands");

  const viewport = new ViewportService(container);
  container.register("viewport", viewport);
  viewport.attachEventListeners();
  viewport.changes.subscribe(() => commands.changes.notify());

  loadSnapSettings();

  /** Exports temporarily scale the graph */
  const isIdle = () => !settings.isScaled;
  /** The graph should not change while the mouse is used to change it */
  const canEdit = () => isIdle() && !viewport.isInUse;

  const clipboard = new ClipboardService(container, canEdit);
  container.register("clipboard", clipboard);
  clipboard.attachEventListeners();

  commands.register(
    ...createHistoryCommands(actionManager, canEdit),
    ...createClipboardCommands(clipboard, canEdit),
    {
      id: "edit.delete",
      label: "Delete",
      menu: "Edit",
      group: "clipboard",
      shortcuts: ["Backspace", "Delete"],
      run: () =>
        actionManager.addAction(new DeleteItemsAction(selection.getItemsIn(graph))),
      isEnabled: () => canEdit() && !selection.empty,
    },
    ...createNudgeCommands(actionManager, selection, canEdit),
    ...createSelectionCommands(graph, actionManager, selection, canEdit),
    ...createViewCommands(container, viewport, settings, isIdle)
  );
}

function createHistoryCommands(actionManager: ActionManager, canEdit: () => boolean): Command[] {
  return [
    {
      id: "edit.undo",
      label: "Undo",
      menu: "Edit",
      group: "history",
      shortcuts: ["Mod+Z"],
      run: () => actionManager.undo(),
      isEnabled: () => canEdit() && actionManager.canUndo,
    },
    {
      id: "edit.redo",
      label: "Redo",
      menu: "Edit",
      group: "history",
      shortcuts: ["Mod+Shift+Z", "Mod+Y"],
      run: () => actionManager.redo(),
      isEnabled: () => canEdit() && actionManager.canRedo,
    },
  ];
}

function createClipboardCommands(
  clipboard: ClipboardService,
  canEdit: () => boolean
): Command[] {
  const menu = "Edit";
  const group = "clipboard";
  const canCopy = () => canEdit() && clipboard.canCopy;
  return [
    {
      id: "edit.cut",
      label: "Cut",
      menu,
      group,
      shortcuts: ["Mod+X"],
      run: () => clipboard.cut(),
      isEnabled: canCopy,
    },
    {
      id: "edit.copy",
      label: "Copy",
      menu,
      group,
      shortcuts: ["Mod+C"],
      run: () => clipboard.copy(),
      isEnabled: canCopy,
    },
    {
      id: "edit.paste",
      label: "Paste",
      menu,
      group,
      shortcuts: ["Mod+V"],
      run: () => clipboard.paste(),
      isEnabled: () => canEdit() && clipboard.canPaste,
    },
    {
      id: "edit.duplicate",
      label: "Duplicate",
      menu,
      group,
      shortcuts: ["Mod+D"],
      run: () => clipboard.duplicate(),
      isEnabled: canCopy,
    },
  ];
}

/**
 * Create the commands to move the selected vertices with the arrow keys.
 * Moving them several times in a row is one step in the history.
 */
function createNudgeCommands(
  actionManager: ActionManager,
  selection: SelectionService,
  canEdit: () => boolean
): Command[] {
  let lastNudge: MoveNodesAction | null = null;
  const nudge = (x: number, y: number) => {
    const nodes = selection.getItemsOfClass(Node);
    const getPositions = () => nodes.map(({ coordinates }) => new Point(coordinates.x, coordinates.y));
    const newPositions = moveTogether(getPositions(), new Vector2d(x, y), getBoxSize());
    const createAction = (): Action => {
      lastNudge = new MoveNodesAction(nodes, getPositions(), newPositions);
      return lastNudge;
    };

    if (lastNudge && actionManager.lastAction === lastNudge && lastNudge.concerns(nodes)) {
      actionManager.replaceLastAction(createAction);
    } else {
      actionManager.addAction(createAction());
    }
  };

  return [
    { distance: NUDGE_DISTANCE, suffix: "", prefix: "" },
    { distance: LARGE_NUDGE_DISTANCE, suffix: "Far", prefix: "Shift+" },
  ].flatMap(({ distance, suffix, prefix }) =>
    NUDGE_DIRECTIONS.map(({ name, x, y }): Command => {
      const direction = name[0].toUpperCase() + name.slice(1);
      return {
        id: `edit.nudge${direction}${suffix}`,
        label: `Move ${name} by ${distance}`,
        menu: "Edit",
        group: "nudge",
        shortcuts: [`${prefix}Arrow${direction}`],
        run: () => nudge(x * distance, y * distance),
        isEnabled: () => canEdit() && selection.getItemsOfClass(Node).length > 0,
        hidden: true,
      };
    })
  );
}

function createSelectionCommands(
  graph: Graph,
  actionManager: ActionManager,
  selection: SelectionService,
  canEdit: () => boolean
): Command[] {
  const menu = "Select";
  const hasNodes = () => canEdit() && graph.getNrOfNodes() > 0;
  const hasSelection = () => canEdit() && !selection.empty;

  const selectChains = () => {
    const chains = new Set<Node>();
    selection
      .getItemsIn(graph)
      .flatMap((item) => {
        if (item instanceof Edge || item instanceof Arrow) {
          return [graph.getNode(item.fromId), graph.getNode(item.toId)];
        }
        return item instanceof Node ? [item] : [];
      })
      .forEach((node) => {
        if (!chains.has(node)) {
          graph.deepConnectedTo(node).forEach((connected) => chains.add(connected));
        }
      });
    actionManager.addAction(new SelectNodesAction([...chains], true));
  };

  return [
    {
      id: "select.all",
      label: "Select all",
      menu,
      shortcuts: ["A", "Mod+A"],
      run: () => actionManager.addAction(new SelectAllNodesAction()),
      isEnabled: hasNodes,
    },
    {
      id: "select.clear",
      label: "Clear selection",
      menu,
      shortcuts: ["C", "Escape"],
      run: () => actionManager.addAction(new ClearSelectionAction()),
      isEnabled: hasSelection,
    },
    {
      id: "select.invert",
      label: "Invert selection",
      menu,
      shortcuts: ["I"],
      run: () => actionManager.addAction(new InvertSelectionAction()),
      isEnabled: hasNodes,
    },
    {
      id: "select.connected",
      label: "Select whole chain",
      menu,
      shortcuts: ["H"],
      run: selectChains,
      isEnabled: hasSelection,
    },
  ];
}

function createViewCommands(
  container: Container,
  viewport: ViewportService,
  settings: GlobalSettings,
  isIdle: () => boolean
): Command[] {
  const menu = "View";
  const toggleSnapping = (setting: "snapToGrid" | "snapToVertices") => {
    updateSnapSettings({ [setting]: !settings[setting] });
    container.get<Application>("app").render(); // show or hide the grid
  };

  return [
    {
      id: "view.zoomIn",
      label: "Zoom in",
      menu,
      group: "zoom",
      shortcuts: ["Mod+=", "Mod++"],
      run: () => viewport.zoomIn(),
      isEnabled: () => isIdle() && viewport.canZoomIn,
    },
    {
      id: "view.zoomOut",
      label: "Zoom out",
      menu,
      group: "zoom",
      shortcuts: ["Mod+-"],
      run: () => viewport.zoomOut(),
      isEnabled: () => isIdle() && viewport.canZoomOut,
    },
    {
      id: "view.zoomReset",
      label: "Zoom to 100%",
      menu,
      group: "zoom",
      shortcuts: ["Mod+0"],
      run: () => viewport.setZoom(1),
      isEnabled: isIdle,
    },
    {
      id: "view.zoomFit",
      label: "Fit to window",
      menu,
      group: "zoom",
      shortcuts: ["Shift+1"],
      run: () => viewport.zoomToFit(),
      isEnabled: isIdle,
    },
    {
      id: "view.snapToGrid",
      label: "Snap to grid",
      menu,
      group: "snapping",
      run: () => toggleSnapping("snapToGrid"),
      isEnabled: isIdle,
      isChecked: () => settings.snapToGrid,
    },
    {
      id: "view.snapToVertices",
      label: "Snap to vertices",
      menu,
      group: "snapping",
      run: () => toggleSnapping("snapToVertices"),
      isEnabled: isIdle,
      isChecked: () => settings.snapToVertices,
    },
  ];
}
