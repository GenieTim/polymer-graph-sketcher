import { Action } from "./Action";
import { Node, graph } from "../models";
import { GraphSnapshot } from "../models/Graph";
import { Selectable, selection } from "../services/SelectionService";

interface MutationState {
  graph: GraphSnapshot;
  selection: Selectable[];
}

/**
 * Action that makes any modification of the graph undoable, by capturing the whole
 * graph before and after. Intended for tools affecting many elements at once; prefer
 * specific actions for small changes, as they need less memory.
 */
export class GraphMutationAction implements Action {
  private before: MutationState | null = null;
  private after: MutationState | null = null;

  /**
   * Creates a new GraphMutationAction.
   *
   * @param mutate - Function that modifies the graph. Only called once: redoing the
   *                 action restores its result.
   */
  constructor(private mutate: () => void) {}

  do() {
    if (this.after) {
      this.restore(this.after);
      return;
    }

    this.before = this.capture();
    this.mutate();
    // Do not keep nodes selected that do not exist anymore
    selection.setSelectedItems(
      selection
        .getSelectedItems()
        .filter((item) => !(item instanceof Node) || graph.hasNode(item.id))
    );
    this.after = this.capture();
  }

  undo() {
    if (this.before) {
      this.restore(this.before);
    }
  }

  private capture(): MutationState {
    return {
      graph: graph.createSnapshot(),
      selection: selection.getSelectedItems(),
    };
  }

  private restore(state: MutationState): void {
    graph.restoreSnapshot(state.graph);
    selection.setSelectedItems(state.selection);
  }
}
