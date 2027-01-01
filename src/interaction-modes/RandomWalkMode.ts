import { InteractionMode } from "./InteractionMode";
import { ActionManager, AddItemsAction } from "../actions";
import { Point } from "../models";

/**
 * Random walk mode - creates a random walk from click point
 */
export class RandomWalkMode implements InteractionMode {
  name = "random_walk";

  constructor(
    private nodeCounter: { value: number },
    private doRandomWalk: (startPoint: Point) => any
  ) {}

  onCanvasClick(point: Point, actionManager: ActionManager): void {
    const walk = this.doRandomWalk(point);
    
    actionManager.addAction(new AddItemsAction(walk.nodes, walk.edges, []));
    
    // The walk uses ids following the largest one in the graph, not the counter
    this.nodeCounter.value = Math.max(
      this.nodeCounter.value,
      ...walk.nodes.map((node: any) => node.id + 1)
    );
  }
}
