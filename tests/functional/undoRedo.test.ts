/**
 * Functional tests for undoing and redoing changes of the graph
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Container } from '@/core/Container';
import { Arrow, Edge, graph, Node, Point } from '@/models';
import { selection } from '@/services/SelectionService';
import { removeTwofunctionalNodes } from '@/topology';
import {
  Action,
  ActionManager,
  AddArrowAction,
  AddItemsAction,
  AddEdgeAction,
  AddNodeAction,
  CompositeAction,
  DeleteArrowsAction,
  DeleteEdgesAction,
  DeleteItemsAction,
  DeleteNodesAction,
  GraphMutationAction,
  InvertSelectionAction,
  MoveNodesAction,
  SelectAllNodesAction,
  SelectNodesAction,
} from '@/actions';
import { createTestContainer, createTestGraph, cleanupTestEnvironment } from '../testUtils';

describe('Undo & redo', () => {
  let container: Container;
  let manager: ActionManager;

  const getState = () =>
    JSON.stringify({
      nodes: graph.getAllNodes(),
      edges: graph.getAllEdges(),
      arrows: graph.getAllArrows(),
      selection: selection.getSelectedItems(),
    });

  beforeEach(() => {
    container = createTestContainer();
    manager = container.get<ActionManager>('actionManager');
    createTestGraph(container, { nodeCount: 4 }); // edges 0-1, 1-2, 2-3
    graph.addArrow(0, 1, '#ff0000', 2);
    graph.addArrow(2, 3, '#00ff00', 4);
    selection.setSelectedItems([graph.getNode(0), graph.getNode(1)]);
  });

  afterEach(() => cleanupTestEnvironment());

  const nodes = (...ids: number[]) => ids.map((id) => graph.getNode(id));
  const cases: Record<string, () => Action> = {
    'adding a node': () => new AddNodeAction(10, new Point(5, 5)),
    'adding nodes': () => new AddItemsAction([new Node(10, new Point(5, 5)), new Node(11, new Point(9, 9))], [], []),
    'adding edges': () => new AddEdgeAction(graph.getNode(3), nodes(0, 1)),
    'adding arrows': () => new AddArrowAction(graph.getNode(3), nodes(0, 1)),
    'deleting edges': () => new DeleteEdgesAction(graph.getAllEdges().slice(0, 2).reverse()),
    'deleting arrows': () => new DeleteArrowsAction([graph.getAllArrows()[0]]),
    'deleting all kinds of items': () =>
      new DeleteItemsAction([graph.getNode(0), graph.getAllArrows()[1], graph.getAllEdges()[0], graph.getAllEdges()[2]]),
    'adding copied items': () =>
      new AddItemsAction(
        [new Node(10, new Point(5, 5)), new Node(11, new Point(9, 9))], [new Edge(10, 11, 3)], [new Arrow(11, 10, 2)]
      ),
    'deleting nodes': () => new DeleteNodesAction(nodes(1, 2)),
    'extending the selection': () => new SelectNodesAction(nodes(2, 3)),
    'inverting the selection': () => new InvertSelectionAction(),
    'removing bifunctional nodes': () => new GraphMutationAction(removeTwofunctionalNodes),
    'clearing the graph': () => new GraphMutationAction(() => graph.clear()),
    'a combination of actions': () =>
      new CompositeAction([new AddNodeAction(10, new Point(5, 5)), new DeleteNodesAction(nodes(0))]),
  };

  Object.entries(cases).forEach(([name, createAction]) => {
    it(`should undo and redo ${name} repeatedly`, () => {
      const before = getState();
      manager.addAction(createAction());
      const after = getState();
      expect(after).not.toBe(before);

      for (let i = 0; i < 3; i++) {
        manager.undo();
        expect(getState()).toBe(before);
        manager.redo();
        expect(getState()).toBe(after);
      }
    });
  });

  it('should redo actions on a node whose creation has been redone', () => {
    manager.addAction(new AddNodeAction(10, new Point(5, 5)));
    const node = graph.getNode(10);
    manager.addAction(new MoveNodesAction([node], [new Point(5, 5)], [new Point(50, 60)]));

    manager.undo();
    manager.undo();
    manager.redo();
    manager.redo();

    expect(graph.getNode(10).coordinates).toMatchObject({ x: 50, y: 60 });
  });

  it.each<[string, () => Action]>([
    ['a node', () => new DeleteNodesAction(nodes(1))],
    ['the items themselves', () => new DeleteItemsAction([graph.getAllEdges()[0], graph.getAllArrows()[0]])],
    ['anything with a tool', () => new GraphMutationAction(() => graph.deleteNode(1))],
  ])('should drop deleted edges and arrows from the selection when deleting %s', (_name, createAction) => {
    const selected = [graph.getNode(3), graph.getAllEdges()[0], graph.getAllArrows()[0]];
    selection.setSelectedItems(selected);
    manager.addAction(createAction());
    expect(selection.getSelectedItems()).toEqual([graph.getNode(3)]);
    manager.undo();
    expect(selection.getSelectedItems()).toEqual(selected);
  });

  it('should restore selected edges when undoing a change of the selection', () => {
    const edge = graph.getAllEdges()[0];
    for (const action of [() => new SelectAllNodesAction(), () => new InvertSelectionAction()]) {
      selection.setSelectedItems([edge]);
      manager.addAction(action());
      expect(selection.getSelectedItems()).toEqual(graph.getAllNodes());
      manager.undo();
      expect(selection.getSelectedItems()).toEqual([edge]);
    }
  });

  it('should replace the last action by another one, as a single step', () => {
    const before = getState();
    manager.addAction(new AddNodeAction(10, new Point(5, 5)));
    manager.replaceLastAction(() => new AddNodeAction(11, new Point(6, 6)));
    expect([graph.hasNode(10), graph.hasNode(11)]).toEqual([false, true]);
    manager.undo();
    expect(getState()).toBe(before);
    expect(manager.canUndo).toBe(false);
  });

  it('should not select a node twice', () => {
    selection.addItem(graph.getNode(0));
    expect(selection.length).toBe(2);
  });
});
