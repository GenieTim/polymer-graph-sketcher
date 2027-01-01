import { ConnectMode } from "./ConnectMode";
import { ActionManager, AddArrowAction } from "../actions";
import { Node } from "../models";

/**
 * Arrow mode - creates arrows between the start and the clicked vertex
 */
export class ArrowMode extends ConnectMode {
  name = "arrow";

  protected applyTo(clickedNode: Node, partners: Node[], actionManager: ActionManager): void {
    // AddArrowAction creates arrows FROM the clicked node TO each partner
    actionManager.addAction(new AddArrowAction(clickedNode, partners));
  }
}
