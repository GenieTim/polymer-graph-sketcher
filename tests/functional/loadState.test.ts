/**
 * Functional tests for importing: it must be undoable, and failures must not change anything
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ActionManager, AddNodeAction, MoveNodesAction } from '@/actions';
import { Container } from '@/core/Container';
import { CanvasFacade } from '@/facades/CanvasFacade';
import { MovieFacade } from '@/facades/MovieFacade';
import { Graph, Node, Point } from '@/models';
import { FileService, SelectionService, StorageService } from '@/services';
import { GlobalSettings } from '@/utils';
import { createTestContainer, createTestGraph, cleanupTestEnvironment } from '../testUtils';

const node = (id: number, x = 10, y = 20) => ({
  id, coordinates: { x, y }, radius: 7, strokeWidth: 1, fillColor: '#111111', strokeColor: '#222222',
});
const frame = { graphState: { nodes: [{ id: 50, x: 1, y: 1 }], edges: [], arrows: [] }, duration: 100, timestamp: 0 };

describe('Loading a drawing', () => {
  let container: Container;
  let graph: Graph;
  let settings: GlobalSettings;
  let selection: SelectionService;
  let manager: ActionManager;
  let movie: MovieFacade;
  let service: FileService;
  let confirmMock: ReturnType<typeof vi.fn>;
  let alertMock: ReturnType<typeof vi.fn>;

  const createState = () => ({
    version: '1.0',
    graph: { nodes: { 50: node(50), 51: node(51, 30, 40) }, edges: [{ fromId: 50, toId: 51, color: '#333333', weight: 3 }] },
    settings: { canvasSize: { x: 300, y: 200 }, backgroundColor: '#123456', borderColor: '#654321', disablePBC: true },
  });
  const getState = () =>
    JSON.stringify({
      // Ids are not reused, so the largest one is not restored
      graph: { ...graph, maxNodeId: undefined },
      settings,
      selection: selection.getItemsOfClass(Node).map(({ id }) => id),
      frames: movie.getSerializableAnimationData(),
      canvas: container.get<CanvasFacade>('canvas').getDimensions(),
    });
  const importText = (text: string) => service.importGraph(new File([text], 'graph.json'));

  beforeEach(() => {
    container = createTestContainer();
    graph = createTestGraph(container, { nodeCount: 3 });
    settings = container.get('settings');
    Object.assign(settings, { backgroundColor: '#ffffff', borderColor: '#000000', disablePBC: false });
    selection = container.get('selection');
    manager = container.get('actionManager');
    movie = container.get('movie');
    service = new FileService(container);
    selection.setSelectedItems([graph.getNode(1)]);
    confirmMock = vi.fn(() => true);
    alertMock = vi.fn();
    vi.stubGlobal('confirm', confirmMock);
    vi.stubGlobal('alert', alertMock);
  });

  afterEach(() => {
    settings.disablePBC = false;
    settings.backgroundColor = '#FFFFFF';
    vi.unstubAllGlobals();
    cleanupTestEnvironment();
  });

  it('leaves the snapping settings of the browser alone, also when undone', () => {
    try {
      service.loadState(createState());
      settings.snapToGrid = true;
      manager.undo();
      expect(settings.snapToGrid).toBe(true);
      const saved = StorageService.serialize(graph, settings).settings;
      expect(Object.keys(saved).filter((name) => /snap|grid/i.test(name))).toEqual([]);
    } finally {
      settings.snapToGrid = false;
    }
  });

  it('can be undone and redone, with the actions before and after', async () => {
    manager.addAction(
      new MoveNodesAction([graph.getNode(0)], [graph.getNode(0).coordinates], [new Point(5, 5)])
    );
    const before = getState();
    await importText(JSON.stringify(createState()));

    expect(graph.getAllNodeIds()).toEqual([50, 51]);
    expect(graph.getNrOfEdges()).toBe(1);
    expect(settings).toMatchObject({ canvasSize: { x: 300, y: 200 }, backgroundColor: '#123456', disablePBC: true });
    expect(container.get<CanvasFacade>('canvas').getDimensions()).toEqual({ width: 300, height: 200 });
    expect(selection.empty).toBe(true);
    expect(container.get<{ value: number }>('nodeCounter').value).toBe(52);
    manager.addAction(new AddNodeAction(52, new Point(1, 2)));
    const after = getState();

    for (let i = 0; i < 2; i++) {
      manager.undo();
      manager.undo();
      expect(getState()).toBe(before);
      manager.undo();
      expect(graph.getNode(0).coordinates.x).toBe(200);
      for (let j = 0; j < 3; j++) manager.redo();
      expect(getState()).toBe(after);
    }
  });

  it('keeps settings changed after importing when undoing and redoing', () => {
    service.loadState(createState());
    settings.borderColor = '#abcdef';
    manager.undo();
    expect(settings.borderColor).toBe('#000000');
    manager.redo();
    expect(settings.borderColor).toBe('#abcdef');
  });

  it('asks before replacing a drawing', async () => {
    confirmMock.mockReturnValue(false);
    const before = getState();
    await importText(JSON.stringify(createState()));
    expect(confirmMock).toHaveBeenCalledOnce();
    expect(confirmMock.mock.calls[0][0]).toContain('Undo');
    expect(getState()).toBe(before);
    expect(manager.canUndo).toBe(false);
  });

  it('does not ask if there is nothing to replace, or if not requested', () => {
    expect(service.loadState(createState())).toBe(true);
    graph.clear();
    expect(service.loadState(createState(), { confirm: true })).toBe(true);
    expect(confirmMock).not.toHaveBeenCalled();
  });

  const nodes = { 50: node(50) };
  const invalid: Record<string, string> = {
    'no JSON': '{"graph": ',
    'an empty file': '',
    'null': 'null',
    'a list': '[]',
    'other JSON': '{"name": "something"}',
    'a missing graph': JSON.stringify({ ...createState(), graph: undefined }),
    'an edge to a missing node': JSON.stringify({
      ...createState(), graph: { nodes, edges: [{ fromId: 50, toId: 99 }] },
    }),
    'an arrow to a missing node': JSON.stringify({
      ...createState(), graph: { nodes, edges: [], arrows: [{ fromId: 50, toId: 99 }] },
    }),
    'an invalid node id': JSON.stringify({ nodes: { a: { ...node(1), id: 'a' } }, edges: [] }),
    'a node without coordinates': JSON.stringify({ nodes: { 1: { id: 1 } }, edges: [] }),
  };
  it.each(Object.entries(invalid))('leaves everything untouched for %s', async (_name, text) => {
    movie.startStopMotionRecording();
    movie.captureStopMotionFrame(100);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = getState();

    await importText(text);

    expect(alertMock).toHaveBeenCalledOnce();
    expect(confirmMock).not.toHaveBeenCalled();
    expect(getState()).toBe(before);
    expect(manager.canUndo).toBe(false);
    vi.restoreAllMocks();
  });

  it('does not change a graph when failing to deserialize', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const before = getState();
    const data = { ...createState(), graph: { nodes, edges: [{ fromId: 50, toId: 99 }] } };
    expect(StorageService.deserialize(data, graph, settings).success).toBe(false);
    expect(getState()).toBe(before);
    vi.restoreAllMocks();
  });

  it('swaps movie frames if the file has some', () => {
    movie.startStopMotionRecording();
    movie.captureStopMotionFrame(100);
    movie.captureStopMotionFrame(200);
    movie.stopStopMotionRecording();
    const before = getState();

    service.loadState({
      ...createState(), animations: { stopMotion: { frames: [frame], frameDuration: 100, isRecording: false } },
    }, { confirm: true });
    expect(confirmMock.mock.calls[0][0]).toContain('2 captured movie frames');
    expect(movie.getStopMotionFrameCount()).toBe(1);

    manager.undo();
    expect(getState()).toBe(before);
    manager.redo();
    expect(movie.getStopMotionFrameCount()).toBe(1);
  });

  it('removes imported movie frames when undoing, if there were none before', () => {
    service.loadState({
      ...createState(), animations: { stopMotion: { frames: [frame], frameDuration: 100, isRecording: true } },
    });
    expect(movie.isStopMotionRecording()).toBe(true);
    manager.undo();
    expect(movie.getStopMotionFrameCount()).toBe(0);
    expect(movie.isStopMotionRecording()).toBe(false);
  });

  it('keeps movie frames if the file has no usable ones', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    movie.startStopMotionRecording();
    movie.captureStopMotionFrame(100);
    service.loadState(createState());
    service.loadState({ ...createState(), animations: { stopMotion: { frames: [{}] } } });
    expect(movie.getStopMotionFrameCount()).toBe(1);
    // Frames captured after importing are not lost by undoing it
    movie.captureStopMotionFrame(100);
    manager.undo();
    expect(movie.getStopMotionFrameCount()).toBe(2);
    vi.restoreAllMocks();
  });

  it('loads files that only contain a graph', () => {
    service.loadState(createState().graph);
    expect(graph.getNrOfNodes()).toBe(2);
    expect(settings.canvasSize).toMatchObject({ x: 800, y: 600 });
  });
});
