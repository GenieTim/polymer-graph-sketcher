/**
 * Functional tests for blending the widths of edges and arrows in stop-motion movies
 */

import { describe, it, expect } from 'vitest';
import { Graph } from '@/models/Graph';
import {
  applyGraphState,
  diffGraphStates,
  getCommonState,
  interpolateLineWidths,
} from '@/animation/interpolation';
import { StopMotionRecorder, type GraphState } from '@/animation/stop-motion-recorder';
import { createMockCanvas } from '../testUtils';

type EdgeTuple = [from: number, to: number, weight: number, color?: string];

const createState = (edges: EdgeTuple[], arrows: EdgeTuple[] = []): GraphState => ({
  nodes: new Map([0, 1, 2].map((id) => [
    id, { x: 100 * (id + 1), y: 100, radius: 5, strokeWidth: 1, fillColor: '#fff', strokeColor: '#000' },
  ])),
  edges: edges.map(([fromId, toId, weight, color = '#000']) => ({ fromId, toId, weight, color })),
  arrows: arrows.map(([fromId, toId, width, color = '#000']) => ({
    fromId, toId, width, color, headAtStart: false, headAtEnd: true,
  })),
});

const interpolate = (start: GraphState, end: GraphState, progress: number) => {
  const diff = diffGraphStates(start, end);
  const graph = new Graph();
  applyGraphState(graph, getCommonState(start, diff));
  interpolateLineWidths(graph, diff, progress);
  return {
    weights: graph.getAllEdges().map((edge) => edge.weight),
    widths: graph.getAllArrows().map((arrow) => arrow.width),
    added: diff.addedEdges.map((edge) => edge.weight),
    removed: diff.removedEdges.map((edge) => edge.weight),
    addedArrows: diff.addedArrows.map((arrow) => arrow.width),
    removedArrows: diff.removedArrows.map((arrow) => arrow.width),
  };
};

describe('Line width interpolation', () => {
  it.each([[0, 2, 1], [0.5, 6, 2], [1, 10, 3]])(
    'should blend widths at progress %d',
    (progress, weight, width) => {
      const result = interpolate(
        createState([[0, 1, 2]], [[1, 2, 1]]),
        createState([[0, 1, 10]], [[1, 2, 3]]),
        progress
      );
      expect(result).toEqual({
        weights: [weight], widths: [width], added: [], removed: [], addedArrows: [], removedArrows: [],
      });
    }
  );

  it.each([[0, [2, 4]], [0.5, [6, 5]], [1, [10, 6]]])(
    'should match reversed and reordered edges at progress %d',
    (progress, weights) => {
      const result = interpolate(
        createState([[0, 1, 2], [1, 2, 4]]),
        createState([[2, 1, 6], [1, 0, 10]]),
        progress
      );
      expect(result).toMatchObject({ weights, added: [], removed: [] });
    }
  );

  it.each([[0, [1, 5]], [0.5, [2, 7]], [1, [3, 9]]])(
    'should pair parallel edges and arrows in order at progress %d',
    (progress, expected) => {
      const start: EdgeTuple[] = [[0, 1, 1], [0, 1, 5]];
      const end: EdgeTuple[] = [[0, 1, 3], [0, 1, 9]];
      expect(interpolate(createState(start, start), createState(end, end), progress)).toMatchObject({
        weights: expected, widths: expected, added: [], removed: [],
      });
    }
  );

  it('should add or remove the surplus of parallel elements', () => {
    const one = createState([[0, 1, 1]], [[0, 1, 1]]);
    const two = createState([[1, 0, 3], [0, 1, 7]], [[0, 1, 3], [0, 1, 7]]);
    expect(interpolate(one, two, 0.5)).toEqual({
      weights: [2], widths: [2], added: [7], removed: [], addedArrows: [7], removedArrows: [],
    });
    expect(interpolate(two, one, 0.5)).toEqual({
      weights: [2], widths: [2], added: [], removed: [7], addedArrows: [], removedArrows: [7],
    });
  });

  it('should not pair arrows of opposite directions, nor different colors', () => {
    const result = interpolate(
      createState([[0, 1, 2, '#f00']], [[0, 1, 1]]),
      createState([[0, 1, 4, '#00f']], [[1, 0, 3]]),
      0.5
    );
    expect(result).toEqual({
      weights: [], widths: [], added: [4], removed: [2], addedArrows: [3], removedArrows: [1],
    });
  });

  it('should blend without drawing edges twice in the frames of a movie', () => {
    const states = [createState([[0, 1, 2]]), createState([[1, 0, 8], [1, 2, 1]])];
    const rendered: { weights: number[]; nrOfExtras: number }[] = [];
    const recorder = new StopMotionRecorder({
      canvas: createMockCanvas(),
      renderCallback: (graph, extras = []) =>
        rendered.push({
          weights: graph.getAllEdges().map((edge) => edge.weight),
          nrOfExtras: extras.length,
        }),
    });
    let index = 0;
    recorder.setGraphStateProvider(() => states[index++]);
    recorder.start();
    recorder.captureFrame(100);
    recorder.captureFrame(100);
    recorder.stop();

    const ctx = createMockCanvas().getContext('2d')!;
    (recorder as any).generateInterpolatedFrames(30).forEach((frame: any) => frame.render(ctx));

    expect(rendered.map((frame) => frame.nrOfExtras)).toEqual([1, 1, 1, 0]);
    expect(rendered.slice(0, 3).map((frame) => frame.weights.length)).toEqual([1, 1, 1]);
    [2, 4, 6, 8].forEach((weight, i) => expect(rendered[i].weights[0]).toBeCloseTo(weight));
    // the captured states are not modified
    expect(states[0].edges[0].weight).toBe(2);
  });
});
