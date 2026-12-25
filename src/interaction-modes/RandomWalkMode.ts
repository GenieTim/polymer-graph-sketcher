import { InteractionMode } from "./InteractionMode";
import { ActionManager, AddNodesAction, AddEdgesAction, CompositeAction } from "../actions";
import { Point } from "../models";
import { UIFacade } from "../facades/UIFacade";

/**
 * Random walk mode - creates a random walk from click point
 */
export class RandomWalkMode implements InteractionMode {
  name = "random_walk";

  constructor(
    private nodeCounter: { value: number },
    private doRandomWalk: (startPoint: Point) => any,
    private uiFacade: UIFacade
  ) {}

  onCanvasClick(point: Point, actionManager: ActionManager): void {
    const walk = this.doRandomWalk(point);
    
    actionManager.addAction(
      new CompositeAction([
        new AddNodesAction(walk.nodes),
        new AddEdgesAction(
          walk.edges.map((edge: any) => edge.fromId),
          walk.edges.map((edge: any) => edge.toId),
          this.uiFacade
        ),
      ])
    );
    
    // The walk uses ids following the largest one in the graph, not the counter
    this.nodeCounter.value = Math.max(
      this.nodeCounter.value,
      ...walk.nodes.map((node: any) => node.id + 1)
    );
  }
}
