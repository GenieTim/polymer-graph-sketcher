/**
 * Functional tests for selecting, dragging and connecting vertices with the mouse
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ActionManager, CompositeAction } from '@/actions';
import { CanvasController } from '@/controllers/CanvasController';
import { Container } from '@/core/Container';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { InteractionModeFactory } from '@/interaction-modes/ModeFactory';
import { Graph, Node, Point } from '@/models';
import { SelectionService } from '@/services';
import { GlobalSettings } from '@/utils';
import { createTestContainer, cleanupTestEnvironment } from '../testUtils';

const ALL_MODES = ['vertex', 'edge', 'arrow', 'select', 'random_walk', 'eraser'];

describe('Canvas interaction', () => {
  let container: Container;
  let canvas: HTMLCanvasElement;
  let controller: CanvasController;
  let graph: Graph;
  let selection: SelectionService;
  let manager: ActionManager;
  let modes: InteractionModeFactory;

  const mouse = (type: string, x: number, y: number, init: MouseEventInit = {}) =>
    canvas.dispatchEvent(
      new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, button: 0, ...init })
    );
  const click = (x: number, y: number, init: MouseEventInit = {}) => {
    mouse('mousedown', x, y, init);
    mouse('mouseup', x, y, init);
    mouse('click', x, y, init);
  };
  const drag = (from: [number, number], to: [number, number], init: MouseEventInit = {}) => {
    mouse('mousedown', ...from, init);
    mouse('mousemove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, init);
    mouse('mousemove', ...to, init);
    mouse('mouseup', ...to, init);
    mouse('click', ...to, init); // as browsers do
  };
  const selectedIds = () => selection.getItemsOfClass(Node).map(({ id }) => id).sort();
  const select = (...ids: number[]) => selection.setSelectedItems(ids.map((id) => graph.getNode(id)));
  const positions = () => graph.getAllNodes().map(({ coordinates: { x, y } }) => [x, y]);
  const undoSteps = () => {
    let steps = 0;
    for (; manager.canUndo; steps++) manager.undo();
    return steps;
  };
  const previews = () => modes.getCurrentMode()!.getTemporaryDrawables!().length;

  beforeEach(() => {
    container = createTestContainer(800, 600);
    canvas = container.get<CanvasFacade>('canvas').canvas;
    document.body.appendChild(canvas);
    graph = container.get('graph');
    selection = container.get('selection');
    manager = container.get('actionManager');
    modes = container.get('modeFactory');
    controller = new CanvasController(container);
    controller.attachEventListeners();

    // A chain 0-1-2, and the lone vertices 3 and 4
    [[100, 100], [200, 100], [300, 100], [100, 300], [300, 300]].forEach(([x, y], id) =>
      graph.setNode(new Node(id, new Point(x, y), 10))
    );
    graph.addEdge(0, 1);
    graph.addEdge(1, 2);
    container.get<{ value: number }>('nodeCounter').value = 5;
  });

  afterEach(() => {
    controller.detachEventListeners();
    GlobalSettings.instance.disablePBC = false;
    vi.restoreAllMocks();
    cleanupTestEnvironment();
  });

  describe('dragging', () => {
    it.each(ALL_MODES.filter((mode) => mode !== 'eraser'))('moves only an unselected vertex, in one undoable step, in mode %s', (mode) => {
      modes.setCurrentMode(mode);
      select(0, 1, 2);
      const before = positions();

      drag([100, 300], [150, 340]);

      const after = before.map((position, id) => (id === 3 ? [150, 340] : position));
      expect(positions()).toEqual(after);
      expect(selectedIds()).toEqual([3]);
      expect(graph.getNrOfNodes()).toBe(5);

      manager.undo();
      expect(positions()).toEqual(before);
      expect(selectedIds()).toEqual([0, 1, 2]);
      expect(manager.canUndo).toBe(false);

      manager.redo();
      expect(positions()).toEqual(after);
      expect(selectedIds()).toEqual([3]);
    });

    it('moves the whole selection when dragging a part of it', () => {
      modes.setCurrentMode('vertex');
      select(0, 1, 2);
      drag([200, 100], [210, 120]);
      expect(positions().slice(0, 4)).toEqual([[110, 120], [210, 120], [310, 120], [100, 300]]);
      expect(selectedIds()).toEqual([0, 1, 2]);
      expect(undoSteps()).toBe(1);
    });

    it('does not count tiny movements as dragging', () => {
      modes.setCurrentMode('select');
      select(0);
      drag([100, 300], [102, 301]);
      expect(positions()[3]).toEqual([100, 300]);
      expect(selectedIds()).toEqual([3]);
    });

    it.each(ALL_MODES.filter((mode) => mode !== 'random_walk'))(
      'does not move anything when starting on empty canvas in mode %s',
      (mode) => {
        modes.setCurrentMode(mode);
        select(0, 1, 2);
        const before = positions();
        drag([400, 400], [450, 450]);
        expect(positions().slice(0, 5)).toEqual(before);
      }
    );

    it('only undoes the change of the selection if the vertex returns to its place', () => {
      modes.setCurrentMode('vertex');
      select(0);
      mouse('mousedown', 100, 300);
      mouse('mousemove', 150, 300);
      mouse('mousemove', 100, 300);
      mouse('mouseup', 100, 300);
      expect(selectedIds()).toEqual([3]);
      manager.undo();
      expect(selectedIds()).toEqual([0]);
      expect(positions()[3]).toEqual([100, 300]);
    });

    it('wraps vertices around the boundaries', () => {
      modes.setCurrentMode('vertex');
      drag([100, 300], [-50, 300]);
      expect(positions()[3]).toEqual([750, 300]);
    });

    it('does not draw a selection rectangle while dragging a vertex', () => {
      modes.setCurrentMode('select');
      mouse('mousedown', 100, 300);
      mouse('mousemove', 180, 340);
      expect(previews()).toBe(0);
      mouse('mouseup', 180, 340);
    });

    it('survives undoing the creation of the dragged vertex meanwhile', () => {
      modes.setCurrentMode('vertex');
      click(500, 500);
      mouse('mousedown', 500, 500);
      mouse('mousemove', 550, 500);
      manager.undo();
      mouse('mouseup', 550, 500);
      expect(graph.getNrOfNodes()).toBe(5);
      expect(selectedIds()).toEqual([]);
      expect(manager.canUndo).toBe(false);
    });

    it('does not start with the mouse released after opening the context menu', () => {
      modes.setCurrentMode('select');
      mouse('mousedown', 100, 300, { ctrlKey: true });
      mouse('contextmenu', 100, 300, { ctrlKey: true });
      mouse('mousemove', 400, 400);
      expect(positions()[3]).toEqual([100, 300]);

      mouse('mousedown', 400, 400, { ctrlKey: true });
      mouse('contextmenu', 400, 400, { ctrlKey: true });
      mouse('mousemove', 450, 450);
      expect(previews()).toBe(0);
    });
  });

  describe('mouse position', () => {
    const display = (left: number, top: number, width: number, height: number) =>
      vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(
        { left, top, width, height, x: left, y: top, right: left + width, bottom: top + height } as DOMRect
      );
    const layout = (sizes: Record<string, number>) =>
      Object.entries(sizes).forEach(([name, value]) =>
        Object.defineProperty(canvas, name, { value, configurable: true })
      );

    it('considers where a scrolled container shows the canvas', () => {
      display(-150, 40, 800, 600);
      modes.setCurrentMode('vertex');
      click(350, 440);
      expect(positions()[5]).toEqual([500, 400]);
    });

    it('considers the displayed size, for clicking and dragging', () => {
      display(20, 10, 400, 150); // scaled by 1/2 and 1/4
      modes.setCurrentMode('select');
      click(20 + 50, 10 + 75);
      expect(selectedIds()).toEqual([3]);

      drag([70, 85], [90, 95]);
      expect(positions()[3]).toEqual([140, 340]);
    });

    it('measures the drag threshold on the screen', () => {
      display(0, 0, 80, 60);
      modes.setCurrentMode('vertex');
      drag([10, 30], [12, 30]); // 20 canvas units, but only 2 pixels
      expect(positions()[3]).toEqual([100, 300]);
    });

    it('excludes the border, also with CSS transforms', () => {
      // 800x600 with borders of 10 px, shown at half the size
      display(0, 0, 410, 310);
      layout({
        offsetWidth: 820, offsetHeight: 620, clientWidth: 800, clientHeight: 600, clientLeft: 10, clientTop: 10,
      });
      const point = container.get<CanvasFacade>('canvas').clientToCanvasCoordinates(55, 105);
      expect(point.x).toBeCloseTo(100);
      expect(point.y).toBeCloseTo(200);
    });

    it('stays finite for a canvas without any size', () => {
      display(5, 5, 0, 0);
      expect(container.get<CanvasFacade>('canvas').clientToCanvasCoordinates(15, 25)).toMatchObject({ x: 10, y: 20 });
    });
  });

  describe('select mode', () => {
    beforeEach(() => {
      modes.setCurrentMode('select');
      select(0, 1);
    });

    it('replaces the selection with a click', () => {
      click(100, 300);
      expect(selectedIds()).toEqual([3]);
    });

    it.each([{ shiftKey: true }, { metaKey: true }, { ctrlKey: true }])('toggles with %o', (modifier) => {
      click(100, 300, modifier);
      expect(selectedIds()).toEqual([0, 1, 3]);
      click(100, 100, modifier);
      expect(selectedIds()).toEqual([1, 3]);
      click(500, 500, modifier);
      expect(selectedIds()).toEqual([1, 3]);
    });

    it('clears the selection with a click on empty canvas', () => {
      click(500, 500);
      expect(selectedIds()).toEqual([]);
      manager.undo();
      expect(selectedIds()).toEqual([0, 1]);
    });

    it('replaces the selection with a rectangle, or adds to it with Shift', () => {
      drag([50, 250], [350, 350]);
      expect(selectedIds()).toEqual([3, 4]);
      drag([250, 50], [350, 150], { shiftKey: true });
      expect(selectedIds()).toEqual([2, 3, 4]);
      drag([500, 400], [550, 450], { shiftKey: true });
      expect(selectedIds()).toEqual([2, 3, 4]);
      drag([500, 400], [550, 450]);
      expect(selectedIds()).toEqual([]);
      expect(undoSteps()).toBe(3);
    });

    it('does not fill the history with unchanged selections', () => {
      click(100, 300);
      click(100, 300);
      click(500, 500);
      click(500, 500);
      drag([500, 400], [550, 450]);
      expect(undoSteps()).toBe(2);
    });
  });

  describe('double-clicks in select mode', () => {
    const doubleClick = (x: number, y: number, init: MouseEventInit = {}) => {
      click(x, y, { detail: 1, ...init });
      click(x, y, { detail: 2, ...init });
    };

    beforeEach(() => modes.setCurrentMode('select'));

    it('selects the whole chain, or adds it with Shift', () => {
      select(4);
      doubleClick(200, 100);
      expect(selectedIds()).toEqual([0, 1, 2]);
      doubleClick(100, 300, { shiftKey: true });
      expect(selectedIds()).toEqual([0, 1, 2, 3]);
      doubleClick(500, 500, { shiftKey: true });
      expect(selectedIds()).toEqual([0, 1, 2, 3]);
      doubleClick(100, 300);
      expect(selectedIds()).toEqual([3]);
      doubleClick(500, 500);
      expect(selectedIds()).toEqual([]);
    });

    it('selects the chain of an edge', () => {
      doubleClick(250, 100);
      expect(selection.getSelectedItems()).toHaveLength(3);
      expect(selectedIds()).toEqual([0, 1, 2]);
    });

    it.each([{}, { shiftKey: true }])('is a single step in the history with %o', (init) => {
      select(0, 4);
      doubleClick(100, 100, init);
      expect(selectedIds()).toEqual(init.shiftKey ? [0, 1, 2, 4] : [0, 1, 2]);
      manager.undo();
      expect(selectedIds()).toEqual([0, 4]);
      expect(manager.canUndo).toBe(false);
      manager.redo();
      expect(selectedIds()).toEqual(init.shiftKey ? [0, 1, 2, 4] : [0, 1, 2]);
    });

    it('leaves no trace if the chain was selected before', () => {
      select(0, 1, 2);
      doubleClick(100, 100);
      expect(selectedIds()).toEqual([0, 1, 2]);
      expect([manager.canUndo, manager.canRedo]).toEqual([false, false]);
    });

    it('does not take back anything else than the first click', () => {
      modes.setCurrentMode('vertex');
      click(500, 500);
      modes.setCurrentMode('select');
      doubleClick(500, 500); // selected already, so the first click has no effect
      expect(graph.getNrOfNodes()).toBe(6);
    });
  });

  describe.each([
    ['edge', () => graph.getNrOfEdges() - 2],
    ['arrow', () => graph.getNrOfArrows()],
  ])('%s mode', (mode, countNew) => {
    beforeEach(() => {
      modes.setCurrentMode(mode);
    });

    it('draws a chain by clicking one vertex after the other', () => {
      click(100, 300);
      expect(countNew()).toBe(0);
      click(300, 300);
      expect(countNew()).toBe(1);
      click(300, 100);
      expect(countNew()).toBe(2);
      expect(selectedIds()).toEqual([2]);

      // An empty click ends the chain
      click(500, 500);
      click(100, 100);
      expect(countNew()).toBe(2);
      expect(selectedIds()).toEqual([0]);
    });

    it('does not connect to several vertices selected before', () => {
      select(0, 1, 2);
      mouse('mousemove', 100, 290);
      expect(previews()).toBe(0);
      click(100, 300);
      expect(countNew()).toBe(0);
      expect(selectedIds()).toEqual([3]);

      mouse('mousemove', 200, 290);
      expect(previews()).toBe(1);
      click(300, 300);
      expect(countNew()).toBe(1);
    });

    it('connects to all selected vertices with Shift', () => {
      select(0, 1, 2);
      mouse('mousemove', 100, 290);
      const shift = (type: string, shiftKey: boolean) =>
        window.dispatchEvent(new KeyboardEvent(type, { key: 'Shift', shiftKey }));
      shift('keydown', true);
      expect(previews()).toBe(3);
      shift('keyup', false);
      expect(previews()).toBe(0);

      click(100, 300, { shiftKey: true });
      expect(countNew()).toBe(3);
      click(100, 100, { shiftKey: true }); // not to itself
      expect(countNew()).toBe(5);
    });

    it('does not connect a vertex to itself', () => {
      click(100, 300);
      click(100, 300);
      expect(countNew()).toBe(0);
    });

    it('continues from a vertex that was just added', () => {
      modes.setCurrentMode('vertex');
      click(500, 500);
      modes.setCurrentMode(mode);
      click(100, 300);
      expect(countNew()).toBe(1);
    });
  });

  it('stops listening once detached', () => {
    controller.detachEventListeners();
    modes.setCurrentMode('vertex');
    click(500, 500);
    drag([100, 300], [200, 300]);
    expect(graph.getNrOfNodes()).toBe(5);
    expect(positions()[3]).toEqual([100, 300]);
  });

  it('reports whether there is something to undo or redo', () => {
    const states: boolean[][] = [];
    manager.changes.subscribe(() => states.push([manager.canUndo, manager.canRedo]));
    manager.addAction(new CompositeAction([]));
    manager.undo();
    manager.redo();
    manager.clear();
    expect(states).toEqual([[true, false], [false, true], [true, false], [false, false]]);
  });
});
