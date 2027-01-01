/**
 * Functional tests for the bundled examples
 */
import { afterEach, describe, expect, it } from 'vitest';
import { EXAMPLES, renderExampleThumbnail } from '@/examples';
import { Graph, getVisibleNodeRadius } from '@/models/Graph';
import { Point } from '@/models';
import { StorageService } from '@/services/StorageService';
import { GlobalSettings } from '@/utils/GlobalSettings';
import { cleanupTestEnvironment } from '../testUtils';

const SIZES = [new Point(825, 445), new Point(400, 700), new Point(1600, 900)];

describe.each(EXAMPLES.map((example) => [example.id, example] as const))('Example %s', (_id, example) => {
  afterEach(cleanupTestEnvironment);

  const load = (size: Point): Graph => {
    const graph = new Graph();
    const state = JSON.parse(JSON.stringify(example.build(size)));
    expect(StorageService.deserialize(state, graph, GlobalSettings.instance).success).toBe(true);
    return graph;
  };

  it('always gives the same data', () => {
    expect(example.build(SIZES[0])).toEqual(example.build(SIZES[0]));
  });

  it.each(SIZES)('loads like a saved file, for a canvas of $x x $y', (size) => {
    const graph = load(size);
    expect(GlobalSettings.instance.canvasSize).toEqual({ x: size.x, y: size.y });
    expect(graph.getNrOfNodes()).toBeGreaterThan(20);
    expect(JSON.parse(JSON.stringify(graph))).toEqual(example.build(size).graph);
  });

  it.each(SIZES)('fits into the frame without overlaps, for a canvas of $x x $y', (size) => {
    const scale = Math.min(size.x / 825, size.y / 445);
    const nodes = load(size).getAllNodes();
    nodes.forEach((node, i) => {
      const { x, y } = node.coordinates;
      const distanceToEdge = Math.min(x, y, size.x - x, size.y - y) - getVisibleNodeRadius(node);
      // The frame takes 12 units
      expect(distanceToEdge).toBeGreaterThan(12 + 4 * scale);
      nodes.slice(i + 1).forEach((other) => {
        const distance = Math.hypot(x - other.coordinates.x, y - other.coordinates.y);
        expect(distance).toBeGreaterThan(getVisibleNodeRadius(node) + getVisibleNodeRadius(other));
      });
    });
  });

  it('is rendered as thumbnail without changing the settings', () => {
    const settings = GlobalSettings.instance;
    const canvasSize = (settings.canvasSize = new Point(50, 50));
    const svg = renderExampleThumbnail(example, 200);
    expect(settings.canvasSize).toBe(canvasSize);
    expect(svg).toMatch(/^<svg/);
    expect(svg).toContain('width="200"');
    expect(svg).toContain('height="108"');
    expect(svg).toContain('viewBox="0 0 825 445"');
    expect(svg.match(/<circle/g)).toHaveLength(load(SIZES[0]).getNrOfNodes());
  });
});

describe('Polymer network example', () => {
  afterEach(cleanupTestEnvironment);

  it('has crosslinks with four strands', () => {
    const graph = new Graph();
    graph.fromJSON(EXAMPLES.find(({ id }) => id === 'network')!.build(SIZES[0]).graph);
    const functionalities = graph.getAllNodes().map(({ id }) => graph.getEdgesInvolvingNode(id).length);
    expect(functionalities.filter((functionality) => functionality > 2)).toEqual(Array(15).fill(4));
  });
});
