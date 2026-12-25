/**
 * Functional tests ensuring that exports look like the canvas on the page,
 * and that exporting does not affect the graph
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Container } from '@/core/Container';
import { Application } from '@/core/Application';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { GlobalSettings } from '@/utils/GlobalSettings';
import { Graph } from '@/models/Graph';
import { ArrowLine } from '@/rendering/ArrowLine';
import { SVGCanvasRenderingContext2D } from '@/rendering/SVGCanvasRenderingContext2D';
import { StorageService } from '@/services/StorageService';
import { createArrowAnimationDrawables, diffGraphStates, interpolateNodePositions } from '@/animation/interpolation';
import type { GraphState } from '@/animation/stop-motion-recorder';
import { createTestContainer, createTestGraph, cleanupTestEnvironment } from '../testUtils';

describe('Export consistency', () => {
  let container: Container;
  let app: Application;
  let canvasFacade: CanvasFacade;
  let settings: GlobalSettings;
  let graph: Graph;

  beforeEach(() => {
    container = createTestContainer(800, 600);
    app = container.get<Application>('app');
    canvasFacade = container.get<CanvasFacade>('canvas');
    settings = container.get<GlobalSettings>('settings');
    graph = createTestGraph(container, { nodeCount: 2 });
  });

  afterEach(() => cleanupTestEnvironment());

  const exportScaled = <T>(factor: number, callback: () => T): T =>
    canvasFacade.withScaledCanvas(callback, factor, app, graph, settings) as T;

  it('should scale all dimensions of an arrow next to an edge', () => {
    graph.addArrow(0, 1, '#ff0000', 2); // thin, i.e., having the minimum head size
    const getArrow = () => graph.toDrawables().find((d) => d instanceof ArrowLine) as ArrowLine;

    const normal = getArrow();
    const scaled = exportScaled(10, getArrow);

    expect(normal.offset).toBeGreaterThan(0);
    (['offset', 'headSize', 'lineWidth', 'nodeRadiusTo'] as const).forEach((key) => {
      expect(scaled[key], key).toBeCloseTo(normal[key] * 10);
    });
  });

  it('should restore parallel edges with different widths', () => {
    graph.addEdge(0, 1, '#ff0000', 7);
    exportScaled(3, () => app.render());
    expect(graph.getAllEdges().map((edge) => edge.weight)).toEqual([2, 7]);
  });

  it('should limit the canvas to a size supported by browsers', () => {
    const size = exportScaled(100, () => ({ ...canvasFacade.getDimensions(), factor: settings.exportScaleFactor }));
    expect(size.width).toBeLessThanOrEqual(16384);
    expect(size.width * size.height).toBeLessThanOrEqual(2 ** 28);
    expect(size.width).toBeCloseTo(800 * size.factor, -1);
    expect(settings.exportScaleFactor).toBe(1);
  });

  it('should not persist the scaling of a running export', () => {
    const state = canvasFacade.withScaledCanvas(
      () => JSON.parse(JSON.stringify(StorageService.serialize(graph, settings))),
      10, app, new Graph(), settings
    ) as any;
    expect(state.settings).toMatchObject({ canvasSize: { x: 800, y: 600 }, isScaled: false });
  });

  describe('Interpolation across the periodic boundary', () => {
    const createState = (x0: number, withArrow: boolean): GraphState => ({
      nodes: new Map([x0, 750].map((x, id) => [
        id, { x, y: 300, radius: 5, strokeWidth: 1, fillColor: '#ffffff', strokeColor: '#000000' },
      ])),
      edges: [],
      arrows: withArrow
        ? [{ fromId: 0, toId: 1, color: '#000000', width: 2, headAtStart: false, headAtEnd: true }]
        : [],
    });

    [1, 10].forEach((factor) => {
      it(`should move nodes the short way at ${factor}x`, () => {
        const start = createState(20, false);
        const end = createState(780, false);
        exportScaled(factor, () => {
          interpolateNodePositions(graph, null, start, end, null, 0.75, [0]);
          expect(graph.getNode(0).coordinates.x).toBeCloseTo(790); // 20 -> -20 = 780
        });
      });

      it(`should grow arrows the short way at ${factor}x`, () => {
        // Rendered from an unscaled graph, as done for movies
        const tempGraph = new Graph();
        createState(50, false).nodes.forEach((node, id) =>
          tempGraph.setNode({ ...node, id, coordinates: { x: node.x, y: node.y } } as any)
        );
        const diff = diffGraphStates(createState(50, false), createState(50, true));
        const arrows = exportScaled(factor, () =>
          createArrowAnimationDrawables(tempGraph, diff, 0.5)
        ) as ArrowLine[];

        // 50 -> 0 on the left, and 850 -> 800 re-entering on the right
        expect(arrows.map((a) => [a.from.x / factor, a.to.x / factor].map(Math.round))).toEqual([[50, 0], [850, 800]]);
      });
    });
  });

  it('should fill arrow heads in SVGs', () => {
    graph.addArrow(0, 1, '#ff0000', 2);
    const ctx = new SVGCanvasRenderingContext2D(800, 600);
    graph.toDrawables().forEach((drawable) => drawable.draw(ctx));

    const polygons = ctx.getSVG().querySelectorAll('polygon');
    expect(polygons).toHaveLength(1);
    expect(polygons[0].getAttribute('points')!.split(' ')).toHaveLength(3);
    expect(polygons[0].getAttribute('style')).toContain('fill: #ff0000');
    // The tip touches the visible edge of the node (radius 10, stroke 2), 10 to the side due to the edge
    const [tipX, tipY] = polygons[0].getAttribute('points')!.split(' ')[0].split(',').map(Number);
    const { x, y } = graph.getNode(1).coordinates;
    expect(Math.hypot(tipX - x, tipY - y)).toBeCloseTo(11, 1);
    expect(ctx.getSVG().getAttribute('viewBox')).toBe('0 0 800 600');
  });
});
