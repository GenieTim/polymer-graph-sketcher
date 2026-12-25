/**
 * Functional tests for undoing and redoing changes of the graph
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Container } from '@/core/Container';
import { UIFacade } from '@/facades/UIFacade';
import { graph, Node, Point } from '@/models';
import { selection } from '@/services/SelectionService';
import { removeTwofunctionalNodes } from '@/topology';
import {
  Action,
  ActionManager,
  AddArrowAction,
  AddEdgeAction,
  AddNodeAction,
  AddNodesAction,
  CompositeAction,
  DeleteArrowsAction,
  DeleteEdgesAction,
  DeleteNodesAction,
  GraphMutationAction,
  InvertSelectionAction,
  MoveNodesAction,
  SelectNodesAction,
} from '@/actions';
import { createTestContainer, createTestGraph, cleanupTestEnvironment } from '../testUtils';

describe('Undo & redo', () => {
  let container: Container;
  let ui: UIFacade;
  let manager: ActionManager;

  const getState = () =>
    JSON.stringify({
      nodes: graph.getAllNodes(),
      edges: graph.getAllEdges(),
      arrows: graph.getAllArrows(),
      selection: selection.getItemsOfClass(Node).map((node) => node.id),
    });

  beforeEach(() => {
    container = createTestContainer();
    ui = container.get<UIFacade>('ui');
    manager = container.get<ActionManager>('actionManager');
    createTestGraph(container, { nodeCount: 4 }); // edges 0-1, 1-2, 2-3
    graph.addArrow(0, 1, '#ff0000', 2);
    graph.addArrow(2, 3, '#00ff00', 4);
    selection.setSelectedItems([graph.getNode(0), graph.getNode(1)]);
  });

  afterEach(() => cleanupTestEnvironment());

  const nodes = (...ids: number[]) => ids.map((id) => graph.getNode(id));
  const cases: Record<string, () => Action> = {
    'adding a node': () => new AddNodeAction(10, new Point(5, 5), ui),
    'adding nodes': () => new AddNodesAction([new Node(10, new Point(5, 5)), new Node(11, new Point(9, 9))]),
    'adding edges': () => new AddEdgeAction(graph.getNode(3), nodes(0, 1), ui),
    'adding arrows': () => new AddArrowAction(graph.getNode(3), nodes(0, 1), ui),
    'deleting edges': () => new DeleteEdgesAction(nodes(0, 1), graph.getNode(2)),
    'deleting arrows': () => new DeleteArrowsAction([graph.getAllArrows()[0]]),
    'deleting nodes': () => new DeleteNodesAction(nodes(1, 2)),
    'extending the selection': () => new SelectNodesAction(nodes(2, 3)),
    'inverting the selection': () => new InvertSelectionAction(),
    'removing bifunctional nodes': () => new GraphMutationAction(removeTwofunctionalNodes),
    'clearing the graph': () => new GraphMutationAction(() => graph.clear()),
    'a combination of actions': () =>
      new CompositeAction([new AddNodeAction(10, new Point(5, 5), ui), new DeleteNodesAction(nodes(0))]),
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
    manager.addAction(new AddNodeAction(10, new Point(5, 5), ui));
    const node = graph.getNode(10);
    manager.addAction(new MoveNodesAction([node], [new Point(5, 5)], [new Point(50, 60)]));

    manager.undo();
    manager.undo();
    manager.redo();
    manager.redo();

    expect(graph.getNode(10).coordinates).toMatchObject({ x: 50, y: 60 });
  });

  it('should not select a node twice', () => {
    selection.addItem(graph.getNode(0));
    expect(selection.length).toBe(2);
  });
});
