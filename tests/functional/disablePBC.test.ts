/**
 * Functional tests for the setting "Disable PBC", beyond how lines are drawn
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Container } from '@/core/Container';
import { CanvasController } from '@/controllers/CanvasController';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { ActionManager } from '@/actions';
import { graph, Node, Point, Vector2d } from '@/models';
import { selection } from '@/services/SelectionService';
import { GraphOperationsService } from '@/services/GraphOperationsService';
import {
  doForceBalanceStep,
  doPositionEquilibrationStep,
  doRandomWalk,
} from '@/services/SimulationService';
import { collapseEdgesByColor } from '@/topology';
import { GlobalSettings } from '@/utils/GlobalSettings';
import {
  applyPBC,
  getShortestDisplacement,
  interpolateCatmullRomWithPBC,
  interpolateCubicWithPBC,
  interpolateWithPBC,
  limitDisplacementToBox,
  moveIntoBox,
  stepInsideBox,
} from '@/utils/PeriodicBoundaryConditions';
import { createTestContainer, cleanupTestEnvironment } from '../testUtils';

const WIDTH = 800;
const HEIGHT = 600;
const box = new Vector2d(WIDTH, HEIGHT);

describe('Disable PBC', () => {
  let container: Container;
  let previousSetting: boolean;

  beforeEach(() => {
    previousSetting = GlobalSettings.instance.disablePBC;
    container = createTestContainer(WIDTH, HEIGHT);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    GlobalSettings.instance.disablePBC = previousSetting;
    vi.restoreAllMocks();
    graph.clear();
    selection.clearSelection();
    cleanupTestEnvironment();
  });

  const setDisabled = (disabled: boolean) => {
    GlobalSettings.instance.disablePBC = disabled;
  };
  const addNode = (id: number, x: number, y: number) => {
    graph.setNode(new Node(id, new Point(x, y), 10));
    return graph.getNode(id);
  };
  const expectAt = (point: Point, x: number, y: number) => {
    expect(point.x).toBeCloseTo(x);
    expect(point.y).toBeCloseTo(y);
  };
  const expectInside = (point: Point) => {
    expect(point.x >= 0 && point.x <= WIDTH).toBe(true);
    expect(point.y >= 0 && point.y <= HEIGHT).toBe(true);
  };

  describe('helpers', () => {
    it('wrap with PBC', () => {
      setDisabled(false);
      expectAt(applyPBC(new Vector2d(700, -500), box.multiply(0.5)), -100, 100);
      expectAt(moveIntoBox(new Point(-10, 610), box), 790, 10);
      expect(getShortestDisplacement(new Point(50, 50), new Point(750, 550), box)).toEqual({ dx: -100, dy: -100 });
    });

    it('do not wrap without PBC, and return copies', () => {
      setDisabled(true);
      const distance = new Vector2d(700, -500);
      const outside = new Point(-10, 610);
      expectAt(applyPBC(distance, box.multiply(0.5)), 700, -500);
      expect(applyPBC(distance, box)).not.toBe(distance);
      expectAt(moveIntoBox(outside, box), -10, 610);
      expect(moveIntoBox(outside, box)).not.toBe(outside);
      expect(getShortestDisplacement(new Point(50, 50), new Point(750, 550), box)).toEqual({ dx: 700, dy: 500 });
    });

    it('mirror steps at walls, and fold steps larger than the box', () => {
      expectAt(stepInsideBox(new Point(100, 100), new Vector2d(10, -20), box), 110, 80);
      expectAt(stepInsideBox(new Point(795, 5), new Vector2d(10, -20), box), 785, 25);
      expectAt(stepInsideBox(new Point(100, 100), new Vector2d(1000, 0), box), 500, 100);
      expectAt(stepInsideBox(new Point(100, 100), new Vector2d(-1000, 0), box), 700, 100);
      expectInside(stepInsideBox(new Point(100, 100), new Vector2d(1e300, -1e300), box));
      expectAt(stepInsideBox(new Point(100, 100), new Vector2d(NaN, Infinity), box), 100, 100);
    });

    it('do not push nodes further out when limiting displacements', () => {
      const points = [new Point(-50, 100), new Point(100, 100)];
      expectAt(limitDisplacementToBox(points, new Vector2d(-10, 0), box), 0, 0);
      expectAt(limitDisplacementToBox(points, new Vector2d(20, 0), box), 20, 0);
    });
  });

  describe('interpolation', () => {
    const start = new Point(50, 300);
    const end = new Point(750, 300);
    const methods = {
      linear: (t: number) => interpolateWithPBC(start, end, t, box),
      cubic: (t: number) => interpolateCubicWithPBC(start, start, end, end, t, box),
      'Catmull-Rom': (t: number) => interpolateCatmullRomWithPBC(start, start, end, end, t, box),
    };

    it.each(Object.entries(methods))('%s crosses the boundary only with PBC', (_name, interpolate) => {
      setDisabled(true);
      expectAt(interpolate(0), 50, 300);
      expectAt(interpolate(0.5), 400, 300);
      expectAt(interpolate(1), 750, 300);

      setDisabled(false);
      const { x } = interpolate(0.5);
      expect(Math.min(x, WIDTH - x)).toBeCloseTo(0);
    });

    it.each([
      ['cubic', interpolateCubicWithPBC],
      ['Catmull-Rom', interpolateCatmullRomWithPBC],
    ])('%s does not overshoot out of the box without PBC', (_name, interpolate) => {
      setDisabled(true);
      const wall = new Point(799, 300);
      const middle = interpolate(new Point(100, 300), wall, wall, new Point(100, 300), 0.5, box);
      expectAt(middle, WIDTH, 300);

      // ... but nodes that are outside do not jump to the wall
      const outside = new Point(900, 300);
      expectAt(interpolate(outside, outside, outside, outside, 0.5, box), 900, 300);
    });

    it('places merged nodes in the middle of the edge as drawn', () => {
      for (const disabled of [true, false]) {
        setDisabled(disabled);
        graph.clear();
        addNode(0, 20, 300);
        addNode(1, 760, 300);
        graph.addEdge(0, 1, '#ff0000', 2);
        collapseEdgesByColor('#ff0000');
        expect(graph.getAllNodes()).toHaveLength(1);
        expectAt(graph.getNode(0).coordinates, disabled ? 390 : 790, 300);
      }
    });
  });

  describe('force balance', () => {
    it('moves to the mean of the neighbours, using direct distances without PBC', () => {
      const node = addNode(0, 50, 300);
      addNode(1, 100, 300);
      addNode(2, 780, 300);
      graph.addEdge(0, 1, '#000000', 2);
      graph.addEdge(0, 2, '#000000', 2);
      selection.setSelectedItems([node]);

      setDisabled(true);
      doForceBalanceStep();
      expectAt(node.coordinates, 440, 300);

      node.coordinates = new Point(50, 300);
      setDisabled(false);
      doForceBalanceStep(); // (50 - 70) / 2
      expectAt(node.coordinates, 40, 300);
    });
  });

  describe('position equilibration', () => {
    it('is repelled across the boundary only with PBC', () => {
      const node = addNode(0, 10, 300);
      addNode(1, 795, 300); // 15 away across the boundary
      selection.setSelectedItems([node]);

      setDisabled(false);
      doPositionEquilibrationStep();
      expectAt(node.coordinates, 10 + 25 / 15, 300);

      node.coordinates = new Point(10, 300);
      setDisabled(true);
      doPositionEquilibrationStep();
      expectAt(node.coordinates, 10 - 25 / 785, 300);
    });

    it('stops nodes at the walls without PBC', () => {
      const node = addNode(0, 1, 300);
      addNode(1, 3, 300);
      selection.setSelectedItems([node]);

      setDisabled(true);
      doPositionEquilibrationStep();
      expectAt(node.coordinates, 0, 300);

      node.coordinates = new Point(1, 300);
      setDisabled(false);
      doPositionEquilibrationStep();
      expectAt(node.coordinates, -9, 300);
    });

    it('returns nodes from outside with at most the usual step', () => {
      const node = addNode(0, -100, 300);
      addNode(1, 400, 300);
      selection.setSelectedItems([node]);
      setDisabled(true);

      doPositionEquilibrationStep();
      expectAt(node.coordinates, -90, 300);
      for (let i = 0; i < 20; i++) {
        doPositionEquilibrationStep();
      }
      expectAt(node.coordinates, 0, 300);
    });
  });

  describe('random walk', () => {
    const walk = (start: Point, stepSize: number, steps: number, maxAngle = 60) => {
      const values = { randomWalkStepSize: stepSize, randomWalkMaxAngle: maxAngle, randomWalkSteps: steps };
      Object.entries(values).forEach(([id, value]) => {
        document.getElementById(id)?.remove();
        const input = document.createElement('input');
        input.id = id;
        Object.defineProperty(input, 'valueAsNumber', { value });
        document.body.appendChild(input);
      });
      return doRandomWalk(start);
    };
    const stepLengths = (nodes: Node[]) =>
      nodes.slice(1).map(({ coordinates: { x, y } }, i) =>
        Math.hypot(x - nodes[i].coordinates.x, y - nodes[i].coordinates.y)
      );

    it('reflects with steps of equal length without PBC', () => {
      setDisabled(true);
      const { nodes, edges } = walk(new Point(790, 10), 50, 1000);
      expect(nodes).toHaveLength(1001);
      expect(edges).toHaveLength(1000);
      nodes.forEach((node) => expectInside(node.coordinates));
      stepLengths(nodes).forEach((length) => expect(length).toBeCloseTo(50));
    });

    it('continues in the reflected direction', () => {
      setDisabled(true);
      vi.spyOn(Math, 'random').mockReturnValue(0); // to the right
      const { nodes } = walk(new Point(780, 300), 50, 3, 0);
      [780, 730, 680, 630].forEach((x, i) => expectAt(nodes[i].coordinates, x, 300));
    });

    it('wraps with PBC', () => {
      setDisabled(false);
      vi.spyOn(Math, 'random').mockReturnValue(0);
      const { nodes } = walk(new Point(780, 300), 50, 2, 0);
      [780, 30, 80].forEach((x, i) => expectAt(nodes[i].coordinates, x, 300));
    });

    it.each([500, 5000, 1e12, 1e300])('stays inside with a step size of %s', (stepSize) => {
      setDisabled(true);
      walk(new Point(400, 300), stepSize, 200).nodes.forEach((node) => expectInside(node.coordinates));
    });

    it('returns inside when started slightly outside', () => {
      setDisabled(true);
      const { nodes } = walk(new Point(-3, 603), 10, 50);
      nodes.slice(1).forEach((node) => expectInside(node.coordinates));
    });
  });

  it.each([true, false])('keeps side chains on the canvas only without PBC (disabled: %s)', (disabled) => {
    setDisabled(disabled);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    addNode(0, 100, 5);
    const node = addNode(1, 200, 5);
    addNode(2, 300, 5);
    graph.addEdge(0, 1, '#000000', 2);
    graph.addEdge(1, 2, '#000000', 2);
    selection.setSelectedItems([node]);
    container.get<{ value: number }>('nodeCounter').value = 3;

    // One chain per side
    new GraphOperationsService(container).generateSideChains(40, 2, 0, 0);
    const added = graph.getAllNodes().filter(({ id }) => id > 2);
    const ys = added.map(({ coordinates }) => coordinates.y).sort((a, b) => a - b);
    expect(ys).toHaveLength(2);
    expect(ys[0]).toBeCloseTo(disabled ? 45 : -35);
    expect(ys[1]).toBeCloseTo(45);
    expect(graph.getAllEdges()).toHaveLength(4);
  });

  describe('dragging', () => {
    let controller: CanvasController;
    let a: Node;
    let b: Node;
    const mouse = (type: string, clientX: number, clientY: number) =>
      ({ type, clientX, clientY, button: 0, target: container.get<CanvasFacade>('canvas').canvas }) as any;
    const move = (x: number, y: number) => (controller as any).handleMouseMove(mouse('mousemove', x, y));

    beforeEach(() => {
      container.get<any>('modeFactory').setCurrentMode('vertex');
      vi.spyOn(container.get<CanvasFacade>('canvas'), 'clientToCanvasCoordinates')
        .mockImplementation((x: number, y: number) => new Point(x, y));
      controller = new CanvasController(container);
      a = addNode(0, 700, 300);
      b = addNode(1, 600, 350);
      selection.setSelectedItems([a, b]);
      (controller as any).handleMouseDown(mouse('mousedown', 700, 300));
    });

    it('stops the selection at the edge, keeping its shape, without PBC', () => {
      setDisabled(true);
      move(850, 310);
      expectAt(a.coordinates, 800, 310);
      expectAt(b.coordinates, 700, 360);

      // The nodes only follow again once the mouse is back on them
      move(820, 310);
      expectAt(a.coordinates, 800, 310);
      move(750, 320);
      expectAt(a.coordinates, 750, 320);
      expectAt(b.coordinates, 650, 370);

      (controller as any).handleMouseUp(mouse('mouseup', 750, 320));
      expectAt(a.coordinates, 750, 320);
      container.get<ActionManager>('actionManager').undo();
      expectAt(a.coordinates, 700, 300);
      expectAt(b.coordinates, 600, 350);
    });

    it('wraps each node with PBC', () => {
      setDisabled(false);
      move(850, 310);
      expectAt(a.coordinates, 50, 310);
      expectAt(b.coordinates, 750, 360);
    });
  });
});
