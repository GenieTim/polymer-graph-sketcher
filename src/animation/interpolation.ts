/**
 * Graph State Interpolation Module
 * 
 * Provides utilities for interpolating between graph states,
 * including node positions (with PBC), edges, and arrows.
 */

import { Point, Graph } from '../models';
import { getArrowEdgeOffset, getVisibleNodeRadius } from '../models/Graph';
import { 
  interpolateWithPBC, 
  interpolateCubicWithPBC,
  interpolateCatmullRomWithPBC,
  getShortestDisplacement,
  getBoxSize 
} from '../utils/PeriodicBoundaryConditions';
import { PartialLine } from '../rendering/PartialLine';
import { ArrowLine } from '../rendering/ArrowLine';
import { GlobalSettings } from '../utils/GlobalSettings';
import type { GraphState } from './stop-motion-recorder';
import type { Drawable } from '../rendering/Drawable';

type EdgeState = GraphState['edges'][number];
type ArrowState = GraphState['arrows'][number];

/** The same element in the start and the end state */
export interface ElementPair<T> {
  start: T;
  end: T;
}

/**
 * Identifies elements that differ between two graph states
 */
export interface GraphStateDiff {
  // Nodes that exist in both states
  commonNodes: number[];
  // Nodes only in the start state (will disappear)
  removedNodes: number[];
  // Nodes only in the end state (will appear)
  addedNodes: number[];
  
  // Edges in both states, in the order of the start state
  commonEdges: ElementPair<EdgeState>[];
  // Edges only in start state (will disappear)
  removedEdges: EdgeState[];
  // Edges only in end state (will appear)
  addedEdges: EdgeState[];
  
  // Arrows in both states, in the order of the start state
  commonArrows: ElementPair<ArrowState>[];
  // Arrows only in start state (will disappear)
  removedArrows: ArrowState[];
  // Arrows only in end state (will appear)
  addedArrows: ArrowState[];
}

/**
 * Find the elements that exist in both lists.
 * Elements with the same key, e.g., parallel edges, are paired in order.
 */
function matchElements<T>(
  start: T[],
  end: T[],
  getKey: (element: T) => string
): { common: ElementPair<T>[]; removed: T[]; added: T[] } {
  const unmatched = new Map<string, T[]>();
  end.forEach(element => {
    const key = getKey(element);
    const elements = unmatched.get(key);
    if (elements) {
      elements.push(element);
    } else {
      unmatched.set(key, [element]);
    }
  });

  const common: ElementPair<T>[] = [];
  const removed: T[] = [];
  start.forEach(element => {
    const match = unmatched.get(getKey(element))?.shift();
    if (match) {
      common.push({ start: element, end: match });
    } else {
      removed.push(element);
    }
  });

  const matched = new Set(common.map(pair => pair.end));
  return { common, removed, added: end.filter(element => !matched.has(element)) };
}

/**
 * Compare two graph states and identify differences
 */
export function diffGraphStates(start: GraphState, end: GraphState): GraphStateDiff {
  const startNodeIds = new Set(start.nodes.keys());
  const endNodeIds = new Set(end.nodes.keys());
  
  const commonNodes = Array.from(startNodeIds).filter(id => endNodeIds.has(id));
  const removedNodes = Array.from(startNodeIds).filter(id => !endNodeIds.has(id));
  const addedNodes = Array.from(endNodeIds).filter(id => !startNodeIds.has(id));
  
  // Edges are undirected, arrows are directional
  const edges = matchElements(start.edges, end.edges, e =>
    `${Math.min(e.fromId, e.toId)}-${Math.max(e.fromId, e.toId)}-${e.color}`
  );
  const arrows = matchElements(start.arrows, end.arrows, a =>
    `${a.fromId}-${a.toId}-${a.color}`
  );
  
  return {
    commonNodes,
    removedNodes,
    addedNodes,
    commonEdges: edges.common,
    removedEdges: edges.removed,
    addedEdges: edges.added,
    commonArrows: arrows.common,
    removedArrows: arrows.removed,
    addedArrows: arrows.added,
  };
}

/**
 * Apply a graph state to the actual graph
 */
export function applyGraphState(graph: Graph, state: GraphState): void {
  // States of older files do not contain the shape of bonds: keep the current one then
  const { zigzagSpacing, zigzagLength, zigzagEndLengths } = graph;

  // Clear existing state
  graph.clear();

  graph.zigzagSpacing = state.zigzagSpacing ?? zigzagSpacing;
  graph.zigzagLength = state.zigzagLength ?? zigzagLength;
  graph.zigzagEndLengths = state.zigzagEndLengths ?? zigzagEndLengths;
  
  // Add nodes
  state.nodes.forEach((nodeData, nodeId) => {
    graph.setNode({
      id: nodeId,
      coordinates: new Point(nodeData.x, nodeData.y),
      radius: nodeData.radius,
      strokeWidth: nodeData.strokeWidth,
      fillColor: nodeData.fillColor,
      strokeColor: nodeData.strokeColor,
    } as any);
  });
  
  // Add edges
  state.edges.forEach(edge => {
    graph.addEdge(edge.fromId, edge.toId, edge.color, edge.weight);
  });
  
  // Add arrows
  state.arrows.forEach(arrow => {
    graph.addArrow(
      arrow.fromId,
      arrow.toId,
      arrow.color,
      arrow.width,
      arrow.headAtStart,
      arrow.headAtEnd
    );
  });
}

/**
 * Interpolate node positions between graph states
 * Supports linear, cubic, and Catmull-Rom interpolation
 * 
 * @param graph - The graph to modify
 * @param prevState - Previous graph state (for higher-order interpolation, can be null)
 * @param startState - Start graph state
 * @param endState - End graph state
 * @param nextState - Next graph state (for higher-order interpolation, can be null)
 * @param progress - Progress from 0 to 1 (between startState and endState)
 * @param commonNodes - Array of node IDs that exist in all relevant states
 */
export function interpolateNodePositions(
  graph: Graph,
  prevState: GraphState | null,
  startState: GraphState,
  endState: GraphState,
  nextState: GraphState | null,
  progress: number,
  commonNodes: number[]
): void {
  const settings = GlobalSettings.instance;
  // The captured states are not scaled, but the box size is during exports
  const boxSize = getBoxSize().multiply(1 / settings.exportScaleFactor);
  
  commonNodes.forEach(nodeId => {
    const prevNode = prevState?.nodes.get(nodeId) || null;
    const startNode = startState.nodes.get(nodeId);
    const endNode = endState.nodes.get(nodeId);
    const nextNode = nextState?.nodes.get(nodeId) || null;
    const graphNode = graph.getNode(nodeId);
    
    if (startNode && endNode && graphNode) {
      const startPos = new Point(startNode.x, startNode.y);
      const endPos = new Point(endNode.x, endNode.y);
      
      let interpolated: Point;
      
      // Choose interpolation method based on settings
      if (settings.interpolationMode === 'cubic') {
        const prevPos = prevNode ? new Point(prevNode.x, prevNode.y) : null;
        const nextPos = nextNode ? new Point(nextNode.x, nextNode.y) : null;
        interpolated = interpolateCubicWithPBC(prevPos, startPos, endPos, nextPos, progress, boxSize);
      } else if (settings.interpolationMode === 'catmull-rom') {
        const prevPos = prevNode ? new Point(prevNode.x, prevNode.y) : null;
        const nextPos = nextNode ? new Point(nextNode.x, nextNode.y) : null;
        interpolated = interpolateCatmullRomWithPBC(prevPos, startPos, endPos, nextPos, progress, boxSize);
      } else {
        // Default: linear interpolation
        interpolated = interpolateWithPBC(startPos, endPos, progress, boxSize);
      }
      
      graphNode.coordinates.x = interpolated.x;
      graphNode.coordinates.y = interpolated.y;
      
      // Also interpolate other properties
      graphNode.radius = startNode.radius + (endNode.radius - startNode.radius) * progress;
      graphNode.strokeWidth = startNode.strokeWidth + (endNode.strokeWidth - startNode.strokeWidth) * progress;
      
      // For colors, we'll just switch at 50% progress (smooth color interpolation is complex)
      if (progress < 0.5) {
        graphNode.fillColor = startNode.fillColor;
        graphNode.strokeColor = startNode.strokeColor;
      } else {
        graphNode.fillColor = endNode.fillColor;
        graphNode.strokeColor = endNode.strokeColor;
      }
    }
  });
}

/**
 * Get the part of the start state that also exists in the end state (and all nodes).
 * The other edges and arrows are drawn as partial lines instead.
 */
export function getCommonState(start: GraphState, diff: GraphStateDiff): GraphState {
  return {
    ...start,
    edges: diff.commonEdges.map(pair => pair.start),
    arrows: diff.commonArrows.map(pair => pair.start),
  };
}

/**
 * Interpolate the widths of the edges and arrows that exist in both states
 *
 * @param graph - The graph to modify, having the state returned by `getCommonState()`
 * @param diff - The difference between the two states
 * @param progress - Progress from 0 to 1
 */
export function interpolateLineWidths(
  graph: Graph,
  diff: GraphStateDiff,
  progress: number
): void {
  const edges = graph.getAllEdges();
  diff.commonEdges.forEach(({ start, end }, i) => {
    edges[i].weight = start.weight + (end.weight - start.weight) * progress;
  });

  const arrows = graph.getAllArrows();
  diff.commonArrows.forEach(({ start, end }, i) => {
    arrows[i].width = start.width + (end.width - start.width) * progress;
  });
}

/**
 * Create partial drawables for appearing/disappearing edges
 */
export function createEdgeAnimationDrawables(
  graph: Graph,
  diff: GraphStateDiff,
  progress: number
): Drawable[] {
  const drawables: Drawable[] = [];
  // The graph is not scaled here, but the drawables must be during exports
  const scaleFactor = GlobalSettings.instance.exportScaleFactor;
  
  // Appearing edges (growing from start to end)
  diff.addedEdges.forEach(edge => {
    // Check if nodes exist in current graph state
    try {
      const fromNode = graph.getNode(edge.fromId);
      const toNode = graph.getNode(edge.toId);
      
      if (fromNode && toNode) {
        const fromPos = fromNode.coordinates;
        const toPos = toNode.coordinates;
        
        // Scale coordinates (same as Graph.toDrawables())
        const scaledFromX = fromPos.x * scaleFactor;
        const scaledFromY = fromPos.y * scaleFactor;
        const scaledToX = toPos.x * scaleFactor;
        const scaledToY = toPos.y * scaleFactor;
        
        // Start from 0.01 instead of 0 so the line is always visible
        const visibleProgress = Math.max(0.01, progress);
        
        const partialLine = new PartialLine(
          { x: scaledFromX, y: scaledFromY },
          { x: scaledToX, y: scaledToY },
          visibleProgress,
          true, // zigZagged
          edge.color,
          edge.weight * scaleFactor,
          graph.zigzagSpacing * scaleFactor,
          graph.zigzagLength * scaleFactor,
          graph.zigzagEndLengths * scaleFactor
        );
        
        drawables.push(partialLine);
      }
    } catch (e) {
      // Node doesn't exist in current graph state (e.g., node is also being added)
      // Skip this edge for now
    }
  });
  
  // Disappearing edges (shrinking from end to start)
  diff.removedEdges.forEach(edge => {
    // Check if nodes exist in current graph state
    try {
      const fromNode = graph.getNode(edge.fromId);
      const toNode = graph.getNode(edge.toId);
      
      if (fromNode && toNode) {
        const fromPos = fromNode.coordinates;
        const toPos = toNode.coordinates;
        
        // Scale coordinates (same as Graph.toDrawables())
        const scaledFromX = fromPos.x * scaleFactor;
        const scaledFromY = fromPos.y * scaleFactor;
        const scaledToX = toPos.x * scaleFactor;
        const scaledToY = toPos.y * scaleFactor;
        
        // Shrink from full to nothing
        const remainingProgress = 1 - progress;
        
        const partialLine = new PartialLine(
          { x: scaledFromX, y: scaledFromY },
          { x: scaledToX, y: scaledToY },
          remainingProgress,
          true, // zigZagged
          edge.color,
          edge.weight * scaleFactor,
          graph.zigzagSpacing * scaleFactor,
          graph.zigzagLength * scaleFactor,
          graph.zigzagEndLengths * scaleFactor
        );
        
        drawables.push(partialLine);
      }
    } catch (e) {
      // Node doesn't exist, skip this edge
    }
  });
  
  return drawables;
}

/**
 * Create the drawables for the first part of an arrow
 *
 * @param fraction - How much of the arrow to draw, from 0 to 1
 * @param showHeads - Whether to draw the arrow heads (if the arrow has any)
 * @param partialEdges - Edges that are not in the graph, but exist alongside the complete arrow
 */
function createPartialArrow(
  graph: Graph,
  arrow: ArrowState,
  fraction: number,
  showHeads: boolean,
  partialEdges: EdgeState[]
): Drawable[] {
  if (!graph.hasNode(arrow.fromId) || !graph.hasNode(arrow.toId)) {
    // e.g., the node is also being added
    return [];
  }

  const settings = GlobalSettings.instance;
  // The graph is not scaled here, but the drawables must be during exports
  const scaleFactor = settings.exportScaleFactor;
  const fromNode = graph.getNode(arrow.fromId);
  const toNode = graph.getNode(arrow.toId);
  const from = fromNode.coordinates;
  const to = toNode.coordinates;

  // Use the same path as the complete arrow, i.e., possibly across the boundary
  const direct = { dx: to.x - from.x, dy: to.y - from.y };
  const { dx, dy } = settings.disablePBC
    ? direct
    : getShortestDisplacement(from, to, getBoxSize().multiply(1 / scaleFactor));

  // Use the same offset as the complete arrow, so that it does not jump to the side
  const hasEdge =
    graph.hasEdgeBetween(arrow.fromId, arrow.toId) ||
    partialEdges.some(edge =>
      (edge.fromId === arrow.fromId && edge.toId === arrow.toId) ||
      (edge.fromId === arrow.toId && edge.toId === arrow.fromId)
    );
  const offset = hasEdge ? getArrowEdgeOffset() : 0;

  const createLine = (shiftX: number, shiftY: number) =>
    new ArrowLine(
      new Point((from.x + shiftX) * scaleFactor, (from.y + shiftY) * scaleFactor),
      new Point(
        (from.x + shiftX + dx * fraction) * scaleFactor,
        (from.y + shiftY + dy * fraction) * scaleFactor
      ),
      arrow.color,
      arrow.width * scaleFactor,
      arrow.headAtStart && showHeads,
      arrow.headAtEnd && showHeads,
      offset,
      getVisibleNodeRadius(fromNode) * scaleFactor,
      getVisibleNodeRadius(toNode) * scaleFactor
    );

  const lines = [createLine(0, 0)];
  if (dx !== direct.dx || dy !== direct.dy) {
    // The part re-entering on the other side of the box
    lines.push(createLine(direct.dx - dx, direct.dy - dy));
  }
  return lines;
}

/**
 * Create partial drawables for appearing/disappearing arrows
 */
export function createArrowAnimationDrawables(
  graph: Graph,
  diff: GraphStateDiff,
  progress: number
): Drawable[] {
  return [
    // Appearing arrows grow, with the heads shown only towards the end
    ...diff.addedArrows.flatMap(arrow =>
      createPartialArrow(graph, arrow, progress, progress > 0.9, diff.addedEdges)
    ),
    // Disappearing arrows shrink, with the heads shown for as long as possible
    ...diff.removedArrows.flatMap(arrow =>
      createPartialArrow(graph, arrow, 1 - progress, progress < 0.9, diff.removedEdges)
    ),
  ];
}
