/**
 * Functional tests for editing on the canvas at different zoom levels: selecting and erasing
 * edges and arrows, the clipboard, snapping, and the commands for all of that
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ActionManager } from '@/actions';
import { registerEditorCommands } from '@/commands/editorCommands';
import { CanvasController } from '@/controllers/CanvasController';
import { Application } from '@/core/Application';
import { CommandRegistry } from '@/core/CommandRegistry';
import { Container } from '@/core/Container';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { InteractionModeFactory } from '@/interaction-modes/ModeFactory';
import { Arrow, Edge, Graph, Node, Point } from '@/models';
import { Circle, Drawable, LineSegments } from '@/rendering';
import { SelectionService } from '@/services';
import { ClipboardService, parseFragment } from '@/services/ClipboardService';
import { loadSnapSettings, updateSnapSettings } from '@/services/SnappingService';
import { ViewportService } from '@/services/ViewportService';
import { GlobalSettings } from '@/utils';
import { createTestContainer, cleanupTestEnvironment, mockLayout } from '../testUtils';

/** Where the canvas starts on the screen */
const LEFT = 30;
const TOP = 20;

describe('Editor', () => {
  let container: Container;
  let canvas: HTMLCanvasElement;
  let controller: CanvasController;
  let viewport: ViewportService;
  let commands: CommandRegistry;
  let graph: Graph;
  let selection: SelectionService;
  let manager: ActionManager;
  let modes: InteractionModeFactory;
  const settings = GlobalSettings.instance;

  /** Dispatch a mouse event at a position given in canvas coordinates */
  const mouse = (type: string, x: number, y: number, init: MouseEventInit = {}, target: Element = canvas) =>
    target.dispatchEvent(
      new MouseEvent(type, {
        clientX: LEFT + x * viewport.zoom, clientY: TOP + y * viewport.zoom,
        bubbles: true, cancelable: true, button: 0, ...init,
      })
    );
  const click = (x: number, y: number, init: MouseEventInit = {}) =>
    ['mousedown', 'mouseup', 'click'].forEach((type) => mouse(type, x, y, init));
  const drag = (points: [number, number][], init: MouseEventInit = {}) => {
    mouse('mousedown', ...points[0], init);
    points.slice(1).forEach((point) => mouse('mousemove', ...point, init));
    mouse('mouseup', ...points[points.length - 1], init);
    if (!init.button) mouse('click', ...points[points.length - 1], init); // as browsers do
  };
  const key = (type: string, init: KeyboardEventInit, target: EventTarget = document.body) => {
    const event = new KeyboardEvent(type, { bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  };
  const edge = (index: number) => graph.getAllEdges()[index];
  const arrow = (index: number) => graph.getAllArrows()[index];
  const selected = () => selection.getSelectedItems();
  const position = (id: number) => {
    const { x, y } = graph.getNode(id).coordinates;
    return [x, y];
  };
  const addNode = (id: number, x: number, y: number) =>
    graph.setNode(new Node(id, new Point(x, y), 10, 2));
  const state = () => JSON.stringify([graph.createSnapshot(), selected()]);
  const drawn = (): Drawable[] => container.get<Application>('app').elementsToDraw.value;
  const highlights = () =>
    drawn().filter((element): element is LineSegments => element instanceof LineSegments);

  beforeEach(() => {
    localStorage.clear();
    Object.assign(settings, { snapToGrid: false, snapToVertices: false, gridSize: 25, disablePBC: false });
    container = createTestContainer(800, 600);
    canvas = container.get<CanvasFacade>('canvas').canvas;
    const area = document.createElement('div');
    area.id = 'canvas-viewport';
    document.body.append(area);
    const parent = document.getElementById('canvas-parent')!;
    area.append(parent);
    parent.append(canvas);
    mockLayout(canvas, LEFT, TOP);

    commands = new CommandRegistry();
    container.register('commands', commands);
    registerEditorCommands(container);
    viewport = container.get('viewport');
    controller = new CanvasController(container);
    controller.attachEventListeners();
    graph = container.get('graph');
    selection = container.get('selection');
    manager = container.get('actionManager');
    modes = container.get('modeFactory');

    // A chain 0-1-2 with an arrow next to its first edge, an arrow 3-4 without edge, and
    // the edge 5-6 that crosses the boundary between the left and the right
    addNode(0, 100, 100);
    addNode(1, 200, 100);
    addNode(2, 300, 100);
    addNode(3, 100, 300);
    addNode(4, 300, 300);
    addNode(5, 50, 500);
    addNode(6, 750, 500);
    graph.addEdge(0, 1);
    graph.addEdge(1, 2);
    graph.addEdge(5, 6);
    graph.addArrow(0, 1);
    graph.addArrow(3, 4);
    container.get<{ value: number }>('nodeCounter').value = 7;
    container.get<Application>('app').render();
  });

  afterEach(() => {
    controller.detachEventListeners();
    viewport.destroy();
    container.get<ClipboardService>('clipboard').detachEventListeners();
    vi.restoreAllMocks();
    cleanupTestEnvironment();
  });

  describe.each([1, 2, 0.5])('selecting at zoom %s', (zoom) => {
    beforeEach(() => {
      viewport.setZoom(zoom);
      modes.setCurrentMode('select');
    });

    it('selects what is clicked on', () => {
      click(250, 100);
      expect(selected()).toEqual([edge(1)]);
      click(200, 300);
      expect(selected()).toEqual([arrow(1)]);
      click(100, 300);
      expect(selected()).toEqual([graph.getNode(3)]);
      click(500, 400);
      expect(selected()).toEqual([]);
    });

    it('tolerates a few pixels on the screen', () => {
      click(200, 300 + 4.5 / zoom);
      expect(selected()).toEqual([arrow(1)]);
      click(200, 300 + 6 / zoom);
      expect(selected()).toEqual([]);
    });

    it('distinguishes an arrow from the edge next to it', () => {
      click(150, 100);
      expect(selected()).toEqual([edge(0)]);
      click(150, 110);
      expect(selected()).toEqual([arrow(0)]);
      click(150, 90);
      expect(selected()).toEqual(zoom === 0.5 ? [edge(0)] : []);
    });

    it('finds edges where they cross the boundary', () => {
      click(20, 500);
      expect(selected()).toEqual([edge(2)]);
      click(400, 500); // the long way between the vertices
      expect(selected()).toEqual([]);
      click(780, 500);
      expect(selected()).toEqual([edge(2)]);
    });

    it('moves vertices by the distance on the canvas', () => {
      drag([[100, 300], [130, 320], [150, 340]]);
      expect(position(3)).toEqual([150, 340]);
    });
  });

  describe('selecting edges and arrows', () => {
    beforeEach(() => modes.setCurrentMode('select'));

    it('finds edges across the whole canvas without periodic boundaries', () => {
      settings.disablePBC = true;
      click(400, 500);
      expect(selected()).toEqual([edge(2)]);
      click(20, 500);
      expect(selected()).toEqual([]);
    });

    it('finds arrows where they cross the boundary, next to an edge', () => {
      graph.addArrow(5, 6);
      // Drawn to the left from 5, so that its side is above the edge
      click(20, 490);
      expect(selected()).toEqual([arrow(2)]);
      click(780, 490);
      expect(selected()).toEqual([arrow(2)]);
      click(780, 510);
      expect(selected()).toEqual([]);
    });

    it('prefers vertices, and the one on top of overlapping edges', () => {
      click(109, 100);
      expect(selected()).toEqual([graph.getNode(0)]);
      graph.addEdge(2, 1);
      click(250, 100);
      expect(selected()).toEqual([edge(3)]);
    });

    it('toggles with Shift, and keeps the selection for empty clicks with it', () => {
      click(100, 300);
      click(250, 100, { shiftKey: true });
      click(200, 300, { shiftKey: true });
      expect(selected()).toEqual([graph.getNode(3), edge(1), arrow(1)]);
      click(250, 100, { shiftKey: true });
      click(500, 400, { shiftKey: true });
      expect(selected()).toEqual([graph.getNode(3), arrow(1)]);
      manager.undo();
      expect(selected()).toEqual([graph.getNode(3), edge(1), arrow(1)]);
    });

    it('selects with a rectangle when dragging from an edge', () => {
      drag([[250, 100], [280, 150], [320, 60]]);
      expect(selected()).toEqual([graph.getNode(2)]);
      expect([position(1), position(2)]).toEqual([[200, 100], [300, 100]]);
    });

    it('keeps selected edges when dragging a selected vertex', () => {
      selection.setSelectedItems([graph.getNode(3), edge(1)]);
      drag([[100, 300], [120, 300], [150, 300]]);
      expect(selected()).toEqual([graph.getNode(3), edge(1)]);
      manager.undo();
      expect(position(3)).toEqual([100, 300]);
      expect(manager.canUndo).toBe(false);
    });

    it('highlights selected edges where they are drawn, but not in exports', () => {
      click(20, 500);
      mouse('mouseleave', 20, 500);
      expect(highlights()).toHaveLength(1);
      expect(highlights()[0].segments).toHaveLength(2);

      const app = container.get<Application>('app');
      const isHighlighted = (elements: Drawable[]) =>
        elements.some((element) => element instanceof LineSegments);
      expect(isHighlighted(app.getExportElements({ transparentBackground: false, includeBorder: true }))).toBe(false);
      container.get<CanvasFacade>('canvas').withScaledCanvas(
        () => {
          app.render();
          expect(isHighlighted(drawn())).toBe(false);
        },
        2, app, graph, settings
      );
      expect(highlights()).toHaveLength(1);
    });

    it('does not fail for selected edges that do not exist anymore', () => {
      click(250, 100);
      graph.deleteNode(1);
      container.get<Application>('app').render();
      expect(highlights()).toHaveLength(0);
    });

    it('is no start vertex for new edges', () => {
      click(250, 100);
      modes.setCurrentMode('edge');
      click(100, 300);
      expect(graph.getNrOfEdges()).toBe(3);
      expect(selected()).toEqual([graph.getNode(3)]);
    });

    it('deletes all kinds of selected items in one step', () => {
      selection.setSelectedItems([graph.getNode(0), edge(1), arrow(1), edge(0)]);
      const before = state();
      commands.execute('edit.delete');
      expect([graph.getNrOfNodes(), graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([6, 1, 0]);
      expect(selected()).toEqual([]);
      expect(commands.isEnabled('edit.delete')).toBe(false);
      manager.undo();
      expect(state()).toBe(before);
      expect(manager.canUndo).toBe(false);
    });
  });

  describe('hovering', () => {
    it.each([['select', 'default'], ['eraser', 'crosshair']])('shows what a click hits in mode %s', (mode, cursor) => {
      modes.setCurrentMode(mode);
      expect(canvas.style.cursor).toBe(cursor);
      mouse('mousemove', 250, 100);
      expect(highlights()).toHaveLength(1);
      expect(canvas.style.cursor).toBe('pointer');
      mouse('mousemove', 500, 400);
      expect(highlights()).toHaveLength(0);
      expect(canvas.style.cursor).toBe(cursor);

      mouse('mousemove', 250, 100);
      mouse('mousemove', 250, 100, {}, document.body); // above a menu
      expect(highlights()).toHaveLength(0);
      mouse('mousemove', 250, 100);
      modes.setCurrentMode('vertex');
      expect(canvas.style.cursor).toBe('');
    });

    it('only renders if something changes', () => {
      modes.setCurrentMode('select');
      const render = vi.spyOn(container.get<Application>('app'), 'render');
      mouse('mousemove', 240, 100);
      mouse('mousemove', 250, 100);
      mouse('mousemove', 260, 100);
      expect(render).toHaveBeenCalledOnce();
    });
  });

  describe('eraser', () => {
    beforeEach(() => modes.setCurrentMode('eraser'));

    it('deletes the vertex, arrow or edge that is clicked on, whatever is selected', () => {
      selection.setSelectedItems([graph.getNode(3), graph.getNode(4)]);
      click(250, 100);
      expect([graph.getNrOfNodes(), graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([7, 2, 2]);
      click(150, 110);
      expect([graph.getNrOfNodes(), graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([7, 2, 1]);
      click(200, 100);
      expect([graph.getNrOfNodes(), graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([6, 1, 1]);
      expect(selected()).toEqual([graph.getNode(3), graph.getNode(4)]);
      click(500, 400);
      manager.undo();
      manager.undo();
      manager.undo();
      expect(manager.canUndo).toBe(false);
      expect([graph.getNrOfNodes(), graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([7, 3, 2]);
    });

    it.each([1, 2, 0.5])('deletes everything that a drag passes in one step at zoom %s', (zoom) => {
      viewport.setZoom(zoom);
      const before = state();
      // Quickly across the edge 1-2, then along the arrow to vertex 4
      drag([[250, 50], [250, 300], [300, 300]]);
      expect(graph.getAllNodeIds()).toEqual([0, 1, 2, 3, 5, 6]);
      expect([graph.getNrOfEdges(), graph.getNrOfArrows()]).toEqual([2, 1]);
      manager.undo();
      expect(state()).toBe(before);
      expect(manager.canUndo).toBe(false);
    });

    it('does not move the vertex that a drag starts on, but deletes it', () => {
      drag([[100, 300], [110, 320], [120, 340]]);
      expect(graph.hasNode(3)).toBe(false);
      expect(graph.getNrOfNodes()).toBe(6);
    });

    it('marks what will be deleted, and survives undoing meanwhile', () => {
      modes.setCurrentMode('vertex');
      click(500, 400);
      modes.setCurrentMode('eraser');
      mouse('mousedown', 480, 400);
      mouse('mousemove', 520, 400);
      expect(graph.getNrOfNodes()).toBe(8);
      expect(modes.getCurrentMode()!.getTemporaryDrawables!()).toHaveLength(1);
      manager.undo();
      mouse('mouseup', 520, 400);
      expect(graph.getNrOfNodes()).toBe(7);
      expect(manager.canUndo).toBe(false);
    });

    it('adds nothing to the history without items', () => {
      drag([[500, 400], [520, 400], [540, 400]]);
      expect(manager.canUndo).toBe(false);
    });
  });

  describe('clipboard', () => {
    const copyChain = () => {
      selection.setSelectedItems([0, 1, 2].map((id) => graph.getNode(id)));
      commands.execute('edit.copy');
    };
    const selectedPositions = () =>
      selection.getItemsOfClass(Node).map(({ coordinates: { x, y } }) => [x, y]);

    it('pastes vertices with their edges, arrows and style, next to the original', () => {
      Object.assign(graph.getNode(1), { radius: 7, strokeWidth: 1.5, fillColor: '#123456', strokeColor: 'red' });
      Object.assign(edge(1), { color: '#abcdef', weight: 4 });
      Object.assign(arrow(0), { color: '#00ff00', width: 3, headAtStart: true, headAtEnd: false });
      copyChain();
      expect(commands.execute('edit.paste')).toBe(true);

      expect(graph.getAllNodeIds()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
      expect(selected()).toEqual([7, 8, 9].map((id) => graph.getNode(id)));
      expect(selectedPositions()).toEqual([[120, 120], [220, 120], [320, 120]]);
      expect(graph.getNode(8)).toMatchObject({ radius: 7, strokeWidth: 1.5, fillColor: '#123456', strokeColor: 'red' });
      expect(graph.getNrOfEdges()).toBe(5);
      expect(edge(4)).toMatchObject({ fromId: 8, toId: 9, color: '#abcdef', weight: 4 });
      expect(graph.getNrOfArrows()).toBe(3);
      expect(arrow(2)).toMatchObject({
        fromId: 7, toId: 8, color: '#00ff00', width: 3, headAtStart: true, headAtEnd: false,
      });
    });

    it('undoes and redoes pasting with the same objects', () => {
      copyChain();
      const before = state();
      commands.execute('edit.paste');
      const after = state();
      const node = graph.getNode(7);
      manager.undo();
      expect(state()).toBe(before);
      manager.redo();
      expect(state()).toBe(after);
      expect(graph.getNode(7)).toBe(node);
    });

    it('moves on with every further copy', () => {
      copyChain();
      [120, 140, 160].forEach((x) => {
        commands.execute('edit.paste');
        expect(selectedPositions()[0]).toEqual([x, x]);
      });
      commands.execute('edit.duplicate');
      expect(selectedPositions()[0]).toEqual([180, 180]);
    });

    it('pastes at the mouse if it is above the canvas', () => {
      copyChain();
      viewport.setZoom(2);
      mouse('mousemove', 400, 400);
      commands.execute('edit.paste');
      expect(selectedPositions()).toEqual([[300, 400], [400, 400], [500, 400]]);
      commands.execute('edit.paste');
      expect(selectedPositions()[1]).toEqual([420, 420]);
      mouse('mousemove', 400, 400, {}, document.body);
      commands.execute('edit.paste');
      expect(selectedPositions()[0]).toEqual([120, 120]);
    });

    it('stays inside the canvas', () => {
      copyChain();
      mouse('mousemove', 790, 595);
      commands.execute('edit.paste');
      expect(selectedPositions()).toEqual([[600, 595], [700, 595], [800, 595]]);
      for (let i = 0; i < 50; i++) {
        commands.execute('edit.paste');
      }
      const keys = graph.getAllNodes().map(({ coordinates: { x, y } }) => `${x},${y}`);
      expect(new Set(keys).size).toBe(keys.length);
      graph.getAllNodes().forEach(({ coordinates: { x, y } }) => {
        expect(x >= 0 && x <= 800 && y >= 0 && y <= 600).toBe(true);
      });
    });

    it('keeps copies together that cross the boundary', () => {
      selection.setSelectedItems([graph.getNode(5), graph.getNode(6)]);
      addNode(20, 1, 500);
      addNode(21, 799, 500);
      selection.setSelectedItems([20, 21].map((id) => graph.getNode(id)));
      commands.execute('edit.duplicate');
      expect(selectedPositions()).toEqual([[21, 520], [19, 520]]);
    });

    it('cuts, and pastes in the original place', () => {
      copyChain();
      commands.execute('edit.cut');
      expect([graph.getNrOfNodes(), graph.getNrOfEdges()]).toEqual([4, 1]);
      commands.execute('edit.paste');
      expect(selectedPositions()).toEqual([[100, 100], [200, 100], [300, 100]]);
      manager.undo();
      manager.undo();
      expect(graph.getNrOfNodes()).toBe(7);
    });

    it('pastes what was copied in another tab', () => {
      copyChain();
      const otherTab = new ClipboardService(container);
      expect(otherTab.canPaste).toBe(true);
      otherTab.paste();
      expect(graph.getNrOfNodes()).toBe(10);
    });

    it('works if the browser blocks any storage and clipboard', () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
      copyChain();
      expect(commands.execute('edit.paste')).toBe(true);
      expect(graph.getNrOfNodes()).toBe(10);
    });

    it('accepts text pasted with the menu of the browser, but not in fields', () => {
      const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      copyChain();
      const paste = (target: Element, text: string) => {
        const event = new Event('paste', { bubbles: true, cancelable: true });
        Object.assign(event, { clipboardData: { getData: () => text } });
        target.dispatchEvent(event);
      };
      const text = writeText.mock.calls[0][0];
      paste(document.getElementById('canvasWidth')!, text);
      paste(document.body, 'Something else');
      expect(graph.getNrOfNodes()).toBe(7);
      paste(document.body, text);
      expect(graph.getNrOfNodes()).toBe(10);
    });

    it('only accepts valid data', () => {
      copyChain();
      const text = localStorage.getItem('polymer-graph-sketcher-clipboard')!;
      expect(parseFragment(text)).not.toBeNull();
      const modify = (change: (data: any) => void) => {
        const data = JSON.parse(text);
        change(data);
        return parseFragment(JSON.stringify(data));
      };
      const changes: ((data: any) => void)[] = [
        (data) => (data.type = 'other'),
        (data) => (data.nodes = []),
        (data) => (data.nodes = { length: 1 }),
        (data) => delete data.edges,
        (data) => (data.nodes[0] = null),
        (data) => (data.nodes[0].id = 1),
        (data) => (data.nodes[0].id = '0'),
        (data) => (data.nodes[0].x = null),
        (data) => (data.nodes[0].x = 1e300),
        (data) => (data.nodes[0].radius = -1),
        (data) => (data.nodes[0].fillColor = '"><script>'),
        (data) => (data.edges[0].toId = 99),
        (data) => (data.edges[0].toId = data.edges[0].fromId),
        (data) => (data.edges[0].weight = '2'),
        (data) => (data.arrows[0].headAtEnd = 1),
      ];
      changes.forEach((change) => expect(modify(change), String(change)).toBeNull());
      expect(parseFragment('{"polymer-graph-sketcher/fragment')).toBeNull();
      expect(parseFragment('null')).toBeNull();
    });

    it('is only available with vertices to copy, and outside of exports and drags', () => {
      const enabled = () => ['copy', 'cut', 'duplicate', 'paste'].map((name) => commands.isEnabled(`edit.${name}`));
      selection.setSelectedItems([edge(0)]);
      expect(enabled()).toEqual([false, false, false, false]);
      copyChain();
      expect(enabled()).toEqual([true, true, true, true]);
      settings.isScaled = true;
      expect(enabled()).toEqual([false, false, false, false]);
      settings.isScaled = false;
      mouse('mousedown', 100, 100);
      expect(enabled()).toEqual([false, false, false, false]);
      mouse('mouseup', 100, 100);
      expect(enabled()).toEqual([true, true, true, true]);
    });
  });

  it('does not undo or redo while the mouse is in use', () => {
    modes.setCurrentMode('select');
    const moveFirst = (to: number) => {
      mouse('mousedown', position(0)[0], 100);
      mouse('mousemove', to, 100);
    };
    moveFirst(150);
    mouse('mouseup', 150, 100);
    moveFirst(180);
    expect(commands.execute('edit.undo')).toBe(false);
    mouse('mouseup', 180, 100);
    expect(commands.execute('edit.undo')).toBe(true);
    expect(position(0)).toEqual([150, 100]);
    mouse('mousedown', 150, 100);
    expect(commands.isEnabled('edit.redo')).toBe(false);
    mouse('mouseup', 150, 100);
    expect(commands.isEnabled('edit.redo')).toBe(true);
  });

  it('can be edited after a click with Ctrl opened the context menu on macOS', () => {
    selection.setSelectedItems([graph.getNode(0)]);
    mouse('mousedown', 500, 50, { ctrlKey: true });
    expect(commands.isEnabled('edit.delete')).toBe(false);
    mouse('contextmenu', 500, 50, { ctrlKey: true });
    expect(commands.isEnabled('edit.delete')).toBe(true);
  });

  it('removes the highlight of a tool when switching to another one', () => {
    modes.setCurrentMode('eraser');
    const count = drawn().length;
    mouse('mousemove', 100, 100);
    expect(drawn()).toHaveLength(count + 1);
    modes.setCurrentMode('vertex');
    expect(drawn()).toHaveLength(count);
  });

  describe('snapping', () => {
    it('places new vertices on the grid, unless Alt is held', () => {
      commands.execute('view.snapToGrid');
      modes.setCurrentMode('vertex');
      click(412, 389);
      expect(position(7)).toEqual([400, 400]);
      click(460, 389, { altKey: true });
      expect(position(8)).toEqual([460, 389]);
    });

    it('stays on the canvas if the grid does not end with it', () => {
      updateSnapSettings({ snapToGrid: true, gridSize: 70 });
      modes.setCurrentMode('vertex');
      click(799, 599);
      expect(position(7)).toEqual([770, 560]);
    });

    it.each([1, 2, 0.5])('aligns with vertices up to some pixels away at zoom %s', (zoom) => {
      viewport.setZoom(zoom);
      commands.execute('view.snapToVertices');
      modes.setCurrentMode('vertex');
      click(300 + 5 / zoom, 400);
      expect(position(7)).toEqual([300, 400]);
      click(300 + 7 / zoom, 450);
      expect(position(8)).toEqual([300 + 7 / zoom, 450]);
    });

    it('moves the selection rigidly, snapping the grabbed vertex', () => {
      addNode(1, 203, 107);
      commands.execute('view.snapToGrid');
      selection.setSelectedItems([graph.getNode(0), graph.getNode(1)]);
      modes.setCurrentMode('select');
      mouse('mousedown', 205, 107);
      mouse('mousemove', 245, 160);
      expect([position(0), position(1)]).toEqual([[147, 143], [250, 150]]);
      // Alt switches it off at once, and on again
      key('keydown', { key: 'Alt', altKey: true });
      expect([position(0), position(1)]).toEqual([[140, 153], [243, 160]]);
      key('keyup', { key: 'Alt' });
      expect(position(1)).toEqual([250, 150]);
      mouse('mouseup', 245, 160);
      manager.undo();
      expect([position(0), position(1)]).toEqual([[100, 100], [203, 107]]);
    });

    it('shows guides only while dragging, and not to the moving vertices', () => {
      commands.execute('view.snapToVertices');
      modes.setCurrentMode('edge');
      selection.setSelectedItems([graph.getNode(3), graph.getNode(0)]);
      mouse('mousedown', 100, 300);
      mouse('mousemove', 196, 350);
      expect(position(3)).toEqual([200, 350]);
      expect(highlights().map(({ segments }) => segments)).toEqual([
        [[new Point(200, 350), new Point(200, 100)]],
      ]);
      mouse('mouseup', 196, 350);
      expect(highlights()).toHaveLength(0);
    });

    it('previews where a new vertex snaps to', () => {
      commands.execute('view.snapToGrid');
      modes.setCurrentMode('vertex');
      mouse('mousemove', 412, 389);
      const preview = modes.getCurrentMode()!.getTemporaryDrawables!();
      expect(preview).toHaveLength(1);
      expect((preview[0] as Circle).center).toEqual({ x: 400, y: 400 });
      mouse('mouseleave', 412, 389);
      expect(modes.getCurrentMode()!.getTemporaryDrawables!()).toEqual([]);
    });

    it('snaps what is pasted at the mouse', () => {
      addNode(0, 101, 103);
      selection.setSelectedItems([graph.getNode(0), graph.getNode(3)]);
      commands.execute('view.snapToGrid');
      commands.execute('edit.copy');
      mouse('mousemove', 412, 389);
      commands.execute('edit.paste');
      const [[x0, y0], [x1, y1]] = selection.getItemsOfClass(Node).map(({ coordinates: { x, y } }) => [x, y]);
      expect([x1 - x0, y1 - y0]).toEqual([-1, 197]);
      expect([x0 % 25, y0 % 25]).toEqual([0, 0]);
    });

    it('draws the grid on the screen only', () => {
      commands.execute('view.snapToGrid');
      expect(highlights()).toHaveLength(1);
      expect(highlights()[0].segments).toHaveLength(31 + 23);
      const app = container.get<Application>('app');
      const exported = app.getExportElements({ transparentBackground: false, includeBorder: true });
      expect(exported.some((element) => element instanceof LineSegments)).toBe(false);
      commands.execute('view.snapToGrid');
      expect(highlights()).toHaveLength(0);
    });

    it('remembers the settings, ignoring invalid ones', () => {
      commands.execute('view.snapToGrid');
      updateSnapSettings({ gridSize: 40 });
      expect(commands.get('view.snapToGrid')!.isChecked!()).toBe(true);
      Object.assign(settings, { snapToGrid: false, gridSize: 25 });
      loadSnapSettings();
      expect(settings).toMatchObject({ snapToGrid: true, gridSize: 40, snapToVertices: false });

      updateSnapSettings({ gridSize: 0 });
      expect(settings.gridSize).toBe(40);
      localStorage.setItem('polymer-graph-sketcher-snapping', '{"gridSize": "x", "snapToGrid": 3}');
      loadSnapSettings();
      localStorage.setItem('polymer-graph-sketcher-snapping', 'null');
      loadSnapSettings();
      expect(settings).toMatchObject({ snapToGrid: true, gridSize: 40 });
    });
  });

  describe('commands', () => {
    it('move the selection with the arrow keys, as one step in the history', () => {
      selection.setSelectedItems([graph.getNode(0), graph.getNode(3)]);
      commands.execute('edit.nudgeRight');
      commands.execute('edit.nudgeDownFar');
      commands.execute('edit.nudgeLeftFar');
      expect([position(0), position(3)]).toEqual([[91, 110], [91, 310]]);
      manager.undo();
      expect([position(0), position(3)]).toEqual([[100, 100], [100, 300]]);
      expect(manager.canUndo).toBe(false);
      manager.redo();

      // Something else in between makes it a new step
      selection.setSelectedItems([graph.getNode(0)]);
      commands.execute('edit.nudgeUp');
      manager.undo();
      expect(position(0)).toEqual([91, 110]);
    });

    it('stop the selection as a whole at the edge without periodic boundaries', () => {
      settings.disablePBC = true;
      addNode(0, 4, 100);
      selection.setSelectedItems([graph.getNode(0), graph.getNode(3)]);
      commands.execute('edit.nudgeLeftFar');
      expect([position(0), position(3)]).toEqual([[0, 100], [96, 300]]);
    });

    it('keep moving the selection out of menus', () => {
      expect(commands.getByMenu('Edit').map(({ id }) => id)).toEqual([
        'edit.undo', 'edit.redo', 'edit.cut', 'edit.copy', 'edit.paste', 'edit.duplicate', 'edit.delete',
      ]);
      expect(commands.get('edit.nudgeUpFar')?.shortcuts).toEqual(['Shift+ArrowUp']);
      expect(commands.isEnabled('edit.nudgeUp')).toBe(false);
    });

    it('change the selection', () => {
      commands.execute('select.all');
      expect(selected()).toHaveLength(7);
      expect(commands.isEnabled('select.clear')).toBe(true);
      commands.execute('select.clear');
      expect(selected()).toEqual([]);
      expect(commands.isEnabled('select.connected')).toBe(false);

      selection.setSelectedItems([edge(0), graph.getNode(5)]);
      commands.execute('select.connected');
      expect(selection.getItemsOfClass(Node).map(({ id }) => id)).toEqual([0, 1, 2, 5, 6]);
      commands.execute('select.invert');
      expect(selected()).toEqual([graph.getNode(3), graph.getNode(4)]);
    });

    it('are all disabled during exports', () => {
      selection.setSelectedItems([graph.getNode(0)]);
      settings.isScaled = true;
      expect(commands.getAll().filter(({ id }) => commands.isEnabled(id))).toEqual([]);
    });
  });

  describe('viewport', () => {
    const wheel = (init: WheelEventInit & { deltaY: number }) => {
      const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
      // happy-dom does not support the modifiers of wheel events
      Object.defineProperties(event, {
        ctrlKey: { value: Boolean(init.ctrlKey) }, metaKey: { value: Boolean(init.metaKey) },
        clientX: { value: init.clientX ?? 0 }, clientY: { value: init.clientY ?? 0 },
      });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const parent = () => document.getElementById('canvas-parent')!;
    const area = () => document.getElementById('canvas-viewport')!;
    const scrolled = () => [area().scrollLeft, area().scrollTop];

    it('zooms by the size of the canvas on the page, without changing the drawing', () => {
      const observer = vi.fn();
      viewport.changes.subscribe(observer);
      const before = state();
      viewport.setZoom(2);
      expect(observer).toHaveBeenLastCalledWith(2);
      [canvas, parent()].forEach(({ style }) => expect([style.width, style.height]).toEqual(['1600px', '1200px']));
      expect([canvas.width, canvas.height]).toEqual([800, 600]);
      expect(state()).toBe(before);
    });

    it('follows changes of the canvas size', () => {
      viewport.setZoom(0.5);
      container.get<CanvasFacade>('canvas').resize(400, 200);
      container.get<Application>('app').render();
      [canvas, parent()].forEach(({ style }) => expect([style.width, style.height]).toEqual(['200px', '100px']));
    });

    it('zooms in steps, and stops at the limits', () => {
      commands.execute('view.zoomIn');
      expect(viewport.zoom).toBe(1.25);
      commands.execute('view.zoomReset');
      commands.execute('view.zoomOut');
      expect(viewport.zoom).toBe(0.75);
      viewport.setZoom(100);
      expect(viewport.zoom).toBe(8);
      expect(commands.isEnabled('view.zoomIn')).toBe(false);
      viewport.setZoom(0);
      expect(viewport.zoom).toBe(0.1);
      expect(commands.isEnabled('view.zoomOut')).toBe(false);
      viewport.setZoom(NaN);
      expect(viewport.zoom).toBe(0.1);
    });

    it('only zooms with Ctrl or Cmd and the wheel', () => {
      expect(wheel({ deltaY: -10 })).toBe(false);
      expect(viewport.zoom).toBe(1);
      expect(wheel({ deltaY: -10, ctrlKey: true })).toBe(true);
      expect(viewport.zoom).toBeCloseTo(Math.exp(0.1));
      wheel({ deltaY: 10, metaKey: true });
      expect(viewport.zoom).toBeCloseTo(1);
      wheel({ deltaY: 3, deltaMode: 1, ctrlKey: true });
      expect(viewport.zoom).toBeCloseTo(Math.exp(-0.25));
    });

    it('keeps what is below the mouse in place', () => {
      wheel({ deltaY: -10, ctrlKey: true, clientX: LEFT + 300, clientY: TOP + 200 });
      const growth = viewport.zoom - 1;
      expect(area().scrollLeft).toBeCloseTo(300 * growth);
      expect(area().scrollTop).toBeCloseTo(200 * growth);
    });

    it('returns to the same place when scrolling was impossible in between', () => {
      const at = { ctrlKey: true, clientX: LEFT + 300, clientY: TOP + 200 };
      // Without space to scroll, as if the canvas was smaller than the visible area
      const scrollBy = vi.spyOn(area(), 'scrollBy').mockImplementation(() => {});
      wheel({ deltaY: -10, ...at });
      scrollBy.mockRestore();
      wheel({ deltaY: -10, ...at });
      expect(area().scrollLeft).toBeCloseTo(300 * (viewport.zoom - 1));
      expect(area().scrollTop).toBeCloseTo(200 * (viewport.zoom - 1));
    });

    it('does not zoom during exports', () => {
      settings.isScaled = true;
      viewport.setZoom(2);
      settings.isScaled = false;
      expect(viewport.zoom).toBe(1);
    });

    it('keeps the displayed size during exports', () => {
      viewport.setZoom(2);
      const app = container.get<Application>('app');
      container.get<CanvasFacade>('canvas').withScaledCanvas(
        () => {
          expect([canvas.width, canvas.style.width]).toEqual([2400, '1600px']);
        },
        3, app, graph, settings
      );
      expect([canvas.width, canvas.style.width]).toEqual([800, '1600px']);
    });

    it('fits the canvas into the window', () => {
      Object.assign(area().style, { padding: '10px' });
      Object.defineProperty(area(), 'clientWidth', { value: 420 });
      Object.defineProperty(area(), 'clientHeight', { value: 1000 });
      commands.execute('view.zoomFit');
      expect(viewport.zoom).toBe(0.5);
    });

    it('pans with the middle button, without using the tool', () => {
      modes.setCurrentMode('vertex');
      drag([[300, 300], [280, 290], [250, 280]], { button: 1 });
      expect(scrolled()).toEqual([50, 20]);
      expect(graph.getNrOfNodes()).toBe(7);
      expect(manager.canUndo).toBe(false);
    });

    it('pans with Space above the canvas, without using the tool or a focused button', () => {
      modes.setCurrentMode('vertex');
      const button = document.createElement('button');
      const onButtonClick = vi.fn();
      button.addEventListener('click', onButtonClick);
      document.body.append(button);
      const space = { code: 'Space', key: ' ' };

      // The mouse is not above the canvas: meant for the button
      expect(key('keydown', space, button).defaultPrevented).toBe(false);

      mouse('mousemove', 100, 300);
      expect(key('keydown', space, button).defaultPrevented).toBe(true);
      expect(canvas.style.cursor).toBe('grab');
      drag([[100, 300], [90, 290], [70, 260]]); // starts on a vertex
      expect(scrolled()).toEqual([30, 40]);
      expect(position(3)).toEqual([100, 300]);
      expect(key('keyup', space, button).defaultPrevented).toBe(true);
      expect(canvas.style.cursor).toBe('');
      expect(graph.getNrOfNodes()).toBe(7);

      click(500, 400);
      expect(graph.getNrOfNodes()).toBe(8);
      button.remove();
    });

    it('leaves Space to fields', () => {
      mouse('mousemove', 100, 300);
      const input = document.getElementById('canvasWidth')!;
      expect(key('keydown', { code: 'Space', key: ' ' }, input).defaultPrevented).toBe(false);
      expect(canvas.style.cursor).toBe('');
    });

    it('draws the selection only on the screen, with its resolution', () => {
      const display = canvas.nextElementSibling as HTMLCanvasElement;
      vi.stubGlobal('devicePixelRatio', 2);
      viewport.setZoom(1.5);
      expect([display.width, display.height]).toEqual([2400, 1800]);
      expect(display.style.width).toBe('1200px');
      viewport.setZoom(8);
      expect(display.width * display.height).toBeLessThanOrEqual(2 ** 24 + 8000);
      vi.unstubAllGlobals();

      const draw = vi.spyOn(container.get<CanvasFacade>('canvas'), 'draw');
      const nrOfElements = drawn().length;
      selection.setSelectedItems([graph.getNode(0), edge(1)]);
      container.get<Application>('app').render();
      expect(drawn()).toHaveLength(nrOfElements + 2);
      expect(draw.mock.calls[0][0]).toHaveLength(nrOfElements);
    });
  });

  it('creates items of the right classes when pasting', () => {
    commands.execute('select.all');
    commands.execute('edit.duplicate');
    expect(graph.getAllEdges().every((item) => item instanceof Edge)).toBe(true);
    expect(graph.getAllArrows().every((item) => item instanceof Arrow)).toBe(true);
  });
});
