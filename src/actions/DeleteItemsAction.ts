import { CompositeAction } from "./CompositeAction";
import { DeleteArrowsAction } from "./DeleteArrowsAction";
import { DeleteEdgesAction } from "./DeleteEdgesAction";
import { DeleteNodesAction } from "./DeleteNodesAction";
import { Arrow, Edge, Node } from "../models";
import { Selectable } from "../services/SelectionService";

/**
 * Action that deletes nodes, edges and arrows at once
 */
export class DeleteItemsAction extends CompositeAction {
  /**
   * Creates a new DeleteItemsAction.
   *
   * @param items - The distinct items of the graph to delete
   */
  constructor(private items: Selectable[]) {
    super([
      // The nodes come last, as they take their remaining edges and arrows with them
      new DeleteArrowsAction(items.filter((item) => item instanceof Arrow)),
      new DeleteEdgesAction(items.filter((item) => item instanceof Edge)),
      new DeleteNodesAction(items.filter((item) => item instanceof Node)),
    ]);
  }

  hasEffect(): boolean {
    return this.items.length > 0;
  }
}
