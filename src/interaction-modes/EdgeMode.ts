import { ConnectMode } from "./ConnectMode";
import { ActionManager, AddEdgeAction } from "../actions";
import { Node } from "../models";

/**
 * Edge mode - creates edges between the start and the clicked vertex
 */
export class EdgeMode extends ConnectMode {
  name = "edge";

  protected applyTo(clickedNode: Node, partners: Node[], actionManager: ActionManager): void {
    // AddEdgeAction creates edges FROM the clicked node TO each partner
    actionManager.addAction(new AddEdgeAction(clickedNode, partners));
  }
}
