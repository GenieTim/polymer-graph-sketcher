import { Graph, Node, Point } from "../models";
import { StorageService } from "../services/StorageService";
import type { SerializedState } from "../services/StorageService";
import { GlobalSettings } from "../utils/GlobalSettings";

/** The canvas size for which the examples are designed; the default size of the canvas */
export const REFERENCE_SIZE: Readonly<Point> = { x: 825, y: 445 };

/** How to draw the beads of a kind, and the bonds between them, at the reference size */
export interface BeadStyle {
  radius: number;
  fill: string;
  stroke: string;
}

const BEAD_STROKE_WIDTH = 1.5;
const BOND_WIDTH = 2.5;
/** What the border and the space around it take at each side; the same for every canvas size */
const FRAME_WIDTH = 12;

/**
 * Create a generator of pseudo-random numbers in [0, 1) that always gives the same sequence (mulberry32)
 */
export function createRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Place points at equal distances along a curve, including its start and end
 *
 * @param curve - Gives the position for a parameter from 0 to 1
 * @param count - The number of points, at least 2
 */
export function placeAlongCurve(curve: (t: number) => Point, count: number): Point[] {
  const steps = 1000;
  const samples = Array.from({ length: steps + 1 }, (_, i) => curve(i / steps));
  const distances = [0];
  for (let i = 1; i <= steps; i++) {
    const { x, y } = samples[i - 1];
    distances.push(distances[i - 1] + Math.hypot(samples[i].x - x, samples[i].y - y));
  }
  let sample = 0;
  return Array.from({ length: count }, (_, i) => {
    const distance = (distances[steps] * i) / (count - 1);
    while (sample < steps && distances[sample] < distance) {
      sample++;
    }
    return samples[sample];
  });
}

/**
 * Collects the beads and bonds of an example, which are specified for the reference size,
 * and fits them into the actual canvas
 */
export class ExampleBuilder {
  private graph = new Graph();
  private scale: number;
  private nextId = 0;

  constructor(private canvasSize: Point) {
    const scaleAlong = (axis: "x" | "y") =>
      (canvasSize[axis] - 2 * FRAME_WIDTH) / (REFERENCE_SIZE[axis] - 2 * FRAME_WIDTH);
    this.scale = Math.max(0.01, Math.min(scaleAlong("x"), scaleAlong("y")));
    this.graph.zigzagSpacing = this.toCanvasLength(4);
    this.graph.zigzagLength = 0; // straight bonds
    this.graph.zigzagEndLengths = this.toCanvasLength(1.5);
  }

  /** @returns the id of the bead */
  addBead(position: Point, { radius, fill, stroke }: BeadStyle): number {
    const toCanvas = (value: number, axis: "x" | "y") =>
      this.canvasSize[axis] / 2 + this.toCanvasLength(value - REFERENCE_SIZE[axis] / 2);
    const id = this.nextId++;
    this.graph.setNode(
      new Node(
        id,
        new Point(toCanvas(position.x, "x"), toCanvas(position.y, "y")),
        this.toCanvasLength(radius),
        this.toCanvasLength(BEAD_STROKE_WIDTH),
        fill,
        stroke
      )
    );
    return id;
  }

  addBond(fromId: number, toId: number, color: string): void {
    this.graph.addEdge(fromId, toId, color, this.toCanvasLength(BOND_WIDTH));
  }

  /**
   * Add beads that are bonded to each other in sequence
   *
   * @param startId - An existing bead to bond the first one to
   * @returns the ids of the new beads
   */
  addChain(positions: Point[], style: BeadStyle, startId?: number): number[] {
    let previous = startId;
    return positions.map((position) => {
      const id = this.addBead(position, style);
      if (previous !== undefined) {
        this.addBond(previous, id, style.stroke);
      }
      previous = id;
      return id;
    });
  }

  /**
   * Get the example as if it was saved to a file
   */
  build(): SerializedState {
    const settings = {
      canvasSize: this.canvasSize,
      backgroundColor: "#ffffff",
      borderColor: "#000000",
      disablePBC: false,
      exportScaleFactor: 1,
    } as GlobalSettings;
    const state = JSON.parse(JSON.stringify(StorageService.serialize(this.graph, settings)));
    delete state.timestamp; // always give the same result
    return state;
  }

  private toCanvasLength(length: number): number {
    return length * this.scale;
  }
}
