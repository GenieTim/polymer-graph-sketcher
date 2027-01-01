/**
 * Regression tests for interactions between recording, importing, clicking and shortcuts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ClearSelectionAction,
  DeleteNodesAction,
  InvertSelectionAction,
  SelectAllNodesAction,
} from '@/actions';
import { VideoEncoder } from '@/animation/video-encoder';
import { CommandRegistry } from '@/core/CommandRegistry';
import { KeyboardController } from '@/controllers/KeyboardController';
import { MovieFacade } from '@/facades/MovieFacade';
import { Graph, Node, Point } from '@/models';
import { Container } from '@/core/Container';
import { createTestContainer, cleanupTestEnvironment } from '../testUtils';

describe('Regressions', () => {
  let container: Container;

  beforeEach(() => {
    container = createTestContainer();
  });

  afterEach(() => cleanupTestEnvironment());

  it('should stop rendering frames when the recorder fails', async () => {
    const encoder = new VideoEncoder({ width: 10, height: 10, fps: 30 });
    const render = vi.fn(() => {
      if (render.mock.calls.length === 2) {
        (encoder as any).mediaRecorder.onerror({ error: new Error('recorder failed') });
      }
    });
    const frames = Array.from({ length: 20 }, () => ({ render, durationMs: 40 }));

    await expect(encoder.encodeVideo(frames)).rejects.toThrow('recorder failed');
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(render.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('should stop a running recording when restoring a stopped one', () => {
    const movie = container.get<MovieFacade>('movie');
    movie.startStopMotionRecording();
    movie.captureStopMotionFrame(100);
    const data = JSON.parse(JSON.stringify(movie.getSerializableAnimationData()));
    data.stopMotion.isRecording = false;

    movie.restoreAnimationData(data, container.get<Graph>('graph'));
    expect(movie.isStopMotionRecording()).toBe(false);

    movie.startStopMotionRecording();
    expect(movie.isStopMotionRecording()).toBe(true);
    expect(movie.getStopMotionFrameCount()).toBe(0);
  });

  it('should find the topmost of overlapping nodes', () => {
    const graph = new Graph();
    graph.setNode(new Node(0, new Point(100, 100), 30));
    graph.setNode(new Node(1, new Point(115, 100), 5));
    graph.setNode(new Node(2, new Point(80, 100), 1));

    expect(graph.findNodeByCoordinates(115, 100)?.id).toBe(1);
    expect(graph.findNodeByCoordinates(100, 100)?.id).toBe(0);
    // Close to the tiny node 2, but visibly on node 0
    expect(graph.findNodeByCoordinates(83, 100)?.id).toBe(0);
    expect(graph.findNodeByCoordinates(200, 100)).toBeNull();
  });

  it('should not let shortcuts choose options of a focused dropdown', () => {
    container.register('ClearSelectionAction', ClearSelectionAction);
    container.register('SelectAllNodesAction', SelectAllNodesAction);
    container.register('InvertSelectionAction', InvertSelectionAction);
    container.register('DeleteNodesAction', DeleteNodesAction);
    container.register('Node', Node);
    container.register('commands', new CommandRegistry());
    const controller = new KeyboardController(container);
    const select = document.createElement('select');
    document.body.appendChild(select);
    const press = (target: HTMLElement, key: string) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true });
      Object.defineProperty(event, 'target', { value: target });
      (controller as any).handleKeyDown(event);
      return event.defaultPrevented;
    };

    expect(press(select, 'd')).toBe(true);
    expect(press(select, 'ArrowDown')).toBe(false);
    expect(press(document.body, 'd')).toBe(false);
    select.remove();
  });
});
