/**
 * Functional tests for the exact position of arrow heads and shafts
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Graph } from '@/models/Graph';
import { Node } from '@/models/Node';
import { Point } from '@/models/Point';
import { GlobalSettings } from '@/utils/GlobalSettings';
import { ArrowLine } from '@/rendering/ArrowLine';
import type { Drawable } from '@/rendering/Drawable';
import { createArrowAnimationDrawables, diffGraphStates } from '@/animation/interpolation';
import type { GraphState } from '@/animation/stop-motion-recorder';
import { cleanupTestEnvironment } from '../testUtils';

type XY = { x: number; y: number };

/** Draw arrows, returning the absolute points of the shafts and heads (tip first) */
function draw(drawables: Drawable[]): { shafts: XY[][]; heads: XY[][] } {
  const shafts: XY[][] = [];
  const heads: XY[][] = [];
  let path: XY[] = [];
  let transform = { x: 0, y: 0, angle: 0 };
  const stack: (typeof transform)[] = [];
  const addPoint = (x: number, y: number) => {
    const { x: tx, y: ty, angle } = transform;
    path.push({
      x: tx + x * Math.cos(angle) - y * Math.sin(angle),
      y: ty + x * Math.sin(angle) + y * Math.cos(angle),
    });
  };
  const ctx = {
    save: () => stack.push({ ...transform }),
    restore: () => { transform = stack.pop()!; },
    translate: (x: number, y: number) => { transform = { ...transform, x, y }; },
    rotate: (angle: number) => { transform = { ...transform, angle }; },
    beginPath: () => { path = []; },
    closePath: () => {},
    moveTo: addPoint,
    lineTo: addPoint,
    stroke: () => shafts.push(path),
    fill: () => heads.push(path),
  };
  drawables
    .filter((d) => d instanceof ArrowLine)
    .forEach((d) => d.draw(ctx as unknown as CanvasRenderingContext2D));
  return { shafts, heads };
}

const expectPoint = (actual: XY, x: number, y: number) => {
  expect(actual.x).toBeCloseTo(x);
  expect(actual.y).toBeCloseTo(y);
};

describe('Arrow geometry', () => {
  const RADIUS = 10;
  const STROKE = 4;
  const EDGE = 12; // the visible radius
  let settings: GlobalSettings;

  beforeEach(() => {
    settings = GlobalSettings.instance;
    settings.canvasSize = new Point(800, 600);
    settings.disablePBC = false;
  });

  afterEach(() => {
    settings.exportScaleFactor = 1;
    settings.disablePBC = false;
    cleanupTestEnvironment();
  });

  const createGraph = (from: XY, to: XY, scale = 1): Graph => {
    const graph = new Graph();
    [from, to].forEach(({ x, y }, id) =>
      graph.setNode(new Node(id, new Point(x * scale, y * scale), RADIUS * scale, STROKE * scale))
    );
    return graph;
  };

  it('should touch the outer edge of the stroke with the tip', () => {
    const graph = createGraph({ x: 100, y: 100 }, { x: 200, y: 100 });
    graph.addArrow(0, 1, '#000', 2);
    const { shafts, heads } = draw(graph.toDrawables());

    expect(heads).toHaveLength(1);
    expectPoint(heads[0][0], 200 - EDGE, 100);
    // from the visible edge of the first node to the base of the head
    expectPoint(shafts[0][0], 100 + EDGE, 100);
    expectPoint(shafts[0][1], 200 - EDGE - 8, 100);
  });

  it('should use the right direction for diagonal arrows with both heads', () => {
    const graph = createGraph({ x: 200, y: 260 }, { x: 140, y: 180 }); // unit vector (-0.6, -0.8)
    graph.addArrow(0, 1, '#000', 4, true, true);
    const { shafts, heads } = draw(graph.toDrawables());

    expectPoint(heads[0][0], 140 + 0.6 * EDGE, 180 + 0.8 * EDGE);
    expectPoint(heads[1][0], 200 - 0.6 * EDGE, 260 - 0.8 * EDGE);
    expectPoint(shafts[0][0], 200 - 0.6 * (EDGE + 12), 260 - 0.8 * (EDGE + 12));
    expectPoint(shafts[0][1], 140 + 0.6 * (EDGE + 12), 180 + 0.8 * (EDGE + 12));
  });

  it('should not let thick lines stick out of the head', () => {
    const graph = createGraph({ x: 100, y: 100 }, { x: 300, y: 100 });
    graph.addArrow(0, 1, '#000', 20);
    const { shafts, heads } = draw(graph.toDrawables());
    // the round cap has to stay within the head, which has an opening angle of 2 * 30 degrees
    const distance = heads[0][0].x - shafts[0][1].x;
    expect(distance * Math.sin(Math.PI / 6)).toBeGreaterThanOrEqual(20 / 2);
  });

  it('should meet the circle when moved to the side by an edge', () => {
    const graph = createGraph({ x: 100, y: 100 }, { x: 200, y: 100 });
    graph.addEdge(0, 1);
    graph.addArrow(0, 1, '#000', 2);
    const tip = draw(graph.toDrawables()).heads[0][0];

    expect(tip.y).toBeCloseTo(110);
    expect(Math.hypot(tip.x - 200, tip.y - 100)).toBeCloseTo(EDGE);
    expect(tip.x).toBeLessThan(200);
  });

  it('should stop next to the edge of nodes that are smaller than the offset', () => {
    const line = new ArrowLine(new Point(0, 0), new Point(100, 0), '#000', 2, false, true, 10, 6, 6);
    expectPoint(draw([line]).heads[0][0], 94, 10);
  });

  it('should shrink the heads if there is little space', () => {
    const graph = createGraph({ x: 100, y: 100 }, { x: 130, y: 100 }); // 6 in between
    graph.addArrow(0, 1, '#000', 2, true, true);
    const { shafts, heads } = draw(graph.toDrawables());

    expect(shafts).toHaveLength(0);
    expectPoint(heads[0][0], 118, 100);
    expect(heads[0][1].x).toBeCloseTo(115);
    expectPoint(heads[1][0], 112, 100);
    expect(heads[1][1].x).toBeCloseTo(115);
  });

  [0, 10, 24].forEach((distance) => {
    it(`should draw nothing between nodes at a distance of ${distance}`, () => {
      const graph = createGraph({ x: 100, y: 100 }, { x: 100 + distance, y: 100 });
      graph.addArrow(0, 1, '#000', 2, true, true);
      expect(draw(graph.toDrawables())).toEqual({ shafts: [], heads: [] });
    });
  });

  it('should touch the nodes across the periodic boundary, on the same side of the edge', () => {
    const graph = createGraph({ x: 50, y: 300 }, { x: 750, y: 300 });
    graph.addEdge(0, 1);
    graph.addArrow(0, 1, '#000', 2);
    const { shafts, heads } = draw(graph.toDrawables());

    const along = Math.sqrt(EDGE ** 2 - 10 ** 2);
    // heading left from the first node, i.e., arriving from the right at the second one
    expect(heads).toHaveLength(2);
    expectPoint(heads[0][0], -50 + along, 290);
    expectPoint(heads[1][0], 750 + along, 290);
    shafts.flat().forEach((point) => expect(point.y).toBeCloseTo(290));
  });

  it('should scale all points linearly in exports', () => {
    const drawScaled = (scale: number) => {
      settings.exportScaleFactor = scale;
      settings.canvasSize = new Point(800 * scale, 600 * scale);
      const graph = createGraph({ x: 100, y: 100 }, { x: 160, y: 180 }, scale);
      graph.addEdge(0, 1);
      graph.addArrow(0, 1, '#000', 2 * scale, true, true);
      const { shafts, heads } = draw(graph.toDrawables());
      return [...shafts, ...heads].flat();
    };
    const normal = drawScaled(1);
    const scaled = drawScaled(5);
    expect(scaled).toHaveLength(normal.length);
    scaled.forEach((point, i) => expectPoint(point, normal[i].x * 5, normal[i].y * 5));
  });

  describe('Growing and shrinking arrows', () => {
    const createState = (from: XY, to: XY, complete: boolean): GraphState => ({
      nodes: new Map([from, to].map(({ x, y }, id) => [
        id, { x, y, radius: RADIUS, strokeWidth: STROKE, fillColor: '#fff', strokeColor: '#000' },
      ])),
      edges: complete ? [{ fromId: 1, toId: 0, color: '#000', weight: 1 }] : [],
      arrows: complete
        ? [{ fromId: 0, toId: 1, color: '#000', width: 2, headAtStart: true, headAtEnd: true }]
        : [],
    });

    ([
      ['directly', { x: 100, y: 100 }, { x: 200, y: 100 }],
      ['across the boundary', { x: 50, y: 300 }, { x: 750, y: 300 }],
    ] as const).forEach(([name, from, to]) => {
      [1, 4].forEach((scale) => {
        it(`should turn into the complete arrow ${name} at ${scale}x, next to a new edge`, () => {
          settings.exportScaleFactor = scale;
          settings.canvasSize = new Point(800 * scale, 600 * scale);

          const complete = createGraph(from, to, scale);
          complete.addEdge(1, 0);
          complete.addArrow(0, 1, '#000', 2 * scale, true, true);
          const expected = draw(complete.toDrawables());
          const byX = (a: XY, b: XY) => a.x - b.x;
          const expectedPoints = [...expected.shafts, ...expected.heads].flat().sort(byX);

          const without = createState(from, to, false);
          const having = createState(from, to, true);
          const graph = createGraph(from, to); // not scaled during movie exports
          [
            createArrowAnimationDrawables(graph, diffGraphStates(without, having), 1),
            createArrowAnimationDrawables(graph, diffGraphStates(having, without), 0),
          ].forEach((drawables) => {
            const { shafts, heads } = draw(drawables);
            const points = [...shafts, ...heads].flat().sort(byX);
            expect(points).toHaveLength(expectedPoints.length);
            points.forEach((point, i) => expect(point.x).toBeCloseTo(expectedPoints[i].x));
            expect(points.reduce((sum, p) => sum + p.y, 0))
              .toBeCloseTo(expectedPoints.reduce((sum, p) => sum + p.y, 0));
          });
        });
      });
    });

    it('should grow steadily without ever pointing backwards', () => {
      const from = { x: 100, y: 100 };
      const to = { x: 200, y: 100 };
      const diff = diffGraphStates(createState(from, to, false), createState(from, to, true));
      const graph = createGraph(from, to);
      let previousEnd = 0;
      for (let progress = 0; progress <= 1; progress += 0.02) {
        const { shafts, heads } = draw(createArrowAnimationDrawables(graph, diff, progress));
        const xs = [...shafts, ...heads].flat().map((point) => point.x);
        if (xs.length === 0) {
          expect(previousEnd).toBe(0);
          continue;
        }
        const end = Math.max(...xs);
        if (previousEnd > 0) {
          expect(end - previousEnd).toBeCloseTo(2); // also when the head appears
        }
        shafts.forEach(([a, b]) => expect(b.x).toBeGreaterThanOrEqual(a.x));
        previousEnd = end;
      }
      expect(previousEnd).toBeGreaterThan(180);
    });
  });
});
