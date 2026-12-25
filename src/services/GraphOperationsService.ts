import { Container } from "../core/Container";
import { Graph, Node, Point, Vector2d } from "../models";
import {
  Action,
  ActionManager,
  AddEdgeAction,
  AddNodeAction,
  CompositeAction,
  GraphMutationAction,
} from "../actions";
import { SelectionService } from "./SelectionService";
import { collapseEdgesByColor, removeTwofunctionalNodes } from "../topology";
import { GlobalSettings, getBoxSize, stepInsideBox } from "../utils";
import type { UIFacade } from "../facades/UIFacade";

/**
 * Service for graph manipulation operations
 * Handles topology operations like side chain generation, node removal, etc.
 */
export class GraphOperationsService {
  private container: Container;

  constructor(container: Container) {
    this.container = container;
  }

  /**
   * Generate side chains on selected nodes
   */
  generateSideChains(
    sideChainLength: number,
    sideChainProbability: number,
    sideChainLengthRandomness: number,
    sideChainAngleRandomness: number
  ): void {
    const selection = this.container.get<SelectionService>("selection");
    const graph = this.container.get<Graph>("graph");
    const actionManager = this.container.get<ActionManager>("actionManager");
    const nodeCounter = this.container.get<{ value: number }>("nodeCounter");
    const uiFacade = this.container.get<UIFacade>("ui");

    const selectedNodes = selection.getItemsOfClass(Node);
    const actions: Action[] = [];

    selectedNodes.forEach((node: Node) => {
      const edges = graph.getEdgesInvolvingNode(node.id);
      if (edges.length !== 2) {
        return;
      }

      const connectedNode1 = graph.getNode(edges[0].getOtherNodeId(node.id));
      const connectedNode2 = graph.getNode(edges[1].getOtherNodeId(node.id));

      if (!connectedNode1 || !connectedNode2) {
        return;
      }

      // Calculate the direction vector of the main chain
      const dirX = connectedNode2.coordinates.x - connectedNode1.coordinates.x;
      const dirY = connectedNode2.coordinates.y - connectedNode1.coordinates.y;
      const length = Math.sqrt(dirX * dirX + dirY * dirY);
      const normalizedDirX = dirX / length;
      const normalizedDirY = dirY / length;

      // Calculate perpendicular vectors
      const perpDirX1 = -normalizedDirY;
      const perpDirY1 = normalizedDirX;
      const perpDirX2 = normalizedDirY;
      const perpDirY2 = -normalizedDirX;

      // Determine number of side chains
      const numSideChains = Math.floor(sideChainProbability);
      const remainingProb = sideChainProbability - numSideChains;
      const totalChains =
        numSideChains + (Math.random() < remainingProb ? 1 : 0);

      let firstDirection = Math.random() < 0.5;

      for (let i = 0; i < totalChains; i++) {
        firstDirection = !firstDirection;
        const perpDirX = firstDirection ? perpDirX1 : perpDirX2;
        const perpDirY = firstDirection ? perpDirY1 : perpDirY2;

        // Add random angle variation
        const angleVariation = Math.PI * sideChainAngleRandomness;
        const randomAngle = (Math.random() * 2 - 1) * angleVariation;
        const cosAngle = Math.cos(randomAngle);
        const sinAngle = Math.sin(randomAngle);
        const finalDirX = perpDirX * cosAngle - perpDirY * sinAngle;
        const finalDirY = perpDirX * sinAngle + perpDirY * cosAngle;

        // Calculate position of new node
        const distance =
          sideChainLength * (1 - sideChainLengthRandomness * Math.random());
        const step = new Vector2d(finalDirX * distance, finalDirY * distance);
        // Without PBC, side chains that would leave the canvas point inwards instead
        const { x: newNodeX, y: newNodeY } = GlobalSettings.instance.disablePBC
          ? stepInsideBox(node.coordinates, step, getBoxSize())
          : new Point(node.coordinates.x + step.x, node.coordinates.y + step.y);

        const newNodeId = nodeCounter.value++;
        const newNode = new Node(
          newNodeId,
          { x: newNodeX, y: newNodeY },
          node.radius,
          node.strokeWidth,
          node.fillColor,
          node.strokeColor
        );

        actions.push(
          new AddNodeAction(newNodeId, { x: newNodeX, y: newNodeY }, uiFacade),
          new AddEdgeAction(node, [newNode], uiFacade)
        );
      }
    });

    if (actions.length > 0) {
      actionManager.addAction(new CompositeAction(actions));
    }
  }

  /**
   * Modify the graph in an undoable way
   */
  private mutateGraph(mutate: () => void): void {
    this.container
      .get<ActionManager>("actionManager")
      .addAction(new GraphMutationAction(mutate));
  }

  /**
   * Remove bifunctional (2-connected) nodes
   */
  removeBifunctionalNodes(): void {
    this.mutateGraph(() => removeTwofunctionalNodes());
  }

  /**
   * Merge/collapse edges by color
   */
  mergeEdgesByColor(color: string): void {
    this.mutateGraph(() => collapseEdgesByColor(color));
  }

  /**
   * Remove duplicate edges from the graph
   */
  removeDuplicateEdges(): void {
    const graph = this.container.get<Graph>("graph");
    this.mutateGraph(() => graph.removeDuplicateEdges());
  }

  /**
   * Remove self-edges from the graph
   */
  removeSelfEdges(): void {
    const graph = this.container.get<Graph>("graph");
    this.mutateGraph(() => graph.cleanupEdges());
  }

  /**
   * Clear the entire graph
   */
  clearGraph(): void {
    const graph = this.container.get<Graph>("graph");
    const modeFactory = this.container.get<any>("modeFactory");

    this.mutateGraph(() => graph.clear());
    modeFactory.setCurrentMode("vertex");
    this.container.get<UIFacade>("ui").setValue("modeSwitch", "vertex");
  }
}
