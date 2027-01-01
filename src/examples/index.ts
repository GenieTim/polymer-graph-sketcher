import { Graph, Point } from "../models";
import { SVGCanvasRenderingContext2D } from "../rendering";
import type { SerializedState } from "../services/StorageService";
import { GlobalSettings } from "../utils/GlobalSettings";
import {
  BeadStyle,
  createRandom,
  ExampleBuilder,
  placeAlongCurve,
  REFERENCE_SIZE,
} from "./ExampleBuilder";

/**
 * A drawing to start from
 */
export interface Example {
  id: string;
  title: string;
  /** One sentence */
  description: string;
  /**
   * Create the drawing for a canvas of the given size, in the format of saved files.
   * The result is always the same for the same size.
   */
  build(canvasSize: Point): SerializedState;
}

const BLUE = { fill: "#8fbbdc", stroke: "#23598a" };
const ORANGE = { fill: "#f6b26b", stroke: "#b45f06" };
const GREEN = { fill: "#9fd0a5", stroke: "#2f7d45" };
const RED = { fill: "#ea9a94", stroke: "#a8322d" };
const PURPLE = { fill: "#c0aede", stroke: "#5f4391" };
const TEAL = { fill: "#8ccfcb", stroke: "#1f7672" };
const DARK = { fill: "#4a5568", stroke: "#1a202c" };

const CENTER = { x: REFERENCE_SIZE.x / 2, y: REFERENCE_SIZE.y / 2 };

function buildLinearChain(canvasSize: Point): SerializedState {
  const builder = new ExampleBuilder(canvasSize);
  const coil = (t: number): Point => {
    const phase = 5 * Math.PI * t + 0.5;
    return {
      x: 90 + 645 * t - 42 * Math.sin(2 * phase), // widens the bends
      y: CENTER.y + (85 + 45 * Math.sin(Math.PI * t)) * Math.sin(phase),
    };
  };
  builder.addChain(placeAlongCurve(coil, 44), { radius: 10, ...BLUE });
  return builder.build();
}

function buildNetwork(canvasSize: Point): SerializedState {
  const builder = new ExampleBuilder(canvasSize);
  const random = createRandom(7);
  const crosslink: BeadStyle = { radius: 11, ...ORANGE };
  const strand: BeadStyle = { radius: 6, ...BLUE };
  const columns = 5;
  const rows = 3;
  const spacing = { x: 140, y: 130 };
  const beadsPerStrand = 5;
  const jitter = (amplitude: number) => (2 * random() - 1) * amplitude;

  const crosslinks = Array.from({ length: columns * rows }, (_, i) => {
    const position = {
      x: CENTER.x + ((i % columns) - (columns - 1) / 2) * spacing.x + jitter(13),
      y: CENTER.y + (Math.floor(i / columns) - (rows - 1) / 2) * spacing.y + jitter(13),
    };
    return { position, id: builder.addBead(position, crosslink) };
  });

  /** Positions of the beads of a wavy strand, without the crosslinks at its ends */
  const placeStrand = (from: Point, to: Point): Point[] => {
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const normal = { x: (from.y - to.y) / length, y: (to.x - from.x) / length };
    const amplitude = (random() < 0.5 ? -1 : 1) * (11 + 7 * random());
    const curve = (t: number): Point => {
      // Straight at the ends, so that the strands of a crosslink keep their distance
      const offset = amplitude * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t);
      return {
        x: from.x + (to.x - from.x) * t + normal.x * offset,
        y: from.y + (to.y - from.y) * t + normal.y * offset,
      };
    };
    return placeAlongCurve(curve, beadsPerStrand + 2).slice(1, -1);
  };

  crosslinks.forEach(({ position, id }, i) => {
    const column = i % columns;
    const row = Math.floor(i / columns);
    const neighbours = [
      ...(column < columns - 1 ? [crosslinks[i + 1]] : []),
      ...(row < rows - 1 ? [crosslinks[i + columns]] : []),
    ];
    neighbours.forEach((neighbour) => {
      const beads = builder.addChain(placeStrand(position, neighbour.position), strand, id);
      builder.addBond(beads[beads.length - 1], neighbour.id, strand.stroke);
    });

    // Dangling strands, so that the crosslinks at the sides have four strands as well
    const addDanglingStrand = (x: number, y: number) => {
      const end = { x: position.x + x, y: position.y + y };
      const beads = placeStrand(position, end);
      const fits = ({ x, y }: Point) =>
        Math.min(x, y, REFERENCE_SIZE.x - x, REFERENCE_SIZE.y - y) > 26;
      const firstOutside = beads.findIndex((bead) => !fits(bead));
      builder.addChain(firstOutside < 0 ? beads : beads.slice(0, firstOutside), strand, id);
    };
    if (column === 0) addDanglingStrand(-spacing.x, 0);
    if (column === columns - 1) addDanglingStrand(spacing.x, 0);
    if (row === 0) addDanglingStrand(0, -spacing.y);
    if (row === rows - 1) addDanglingStrand(0, spacing.y);
  });
  return builder.build();
}

function buildBottlebrush(canvasSize: Point): SerializedState {
  const builder = new ExampleBuilder(canvasSize);
  const random = createRandom(3);
  const wave = (t: number): Point => ({
    x: 85 + 655 * t,
    y: CENTER.y + 26 * Math.sin(2 * Math.PI * t),
  });
  const positions = placeAlongCurve(wave, 27);
  const backbone = builder.addChain(positions, { radius: 9, ...DARK });
  const sideChainStyles = [ORANGE, TEAL].map((colors) => ({ radius: 6.5, ...colors }));

  positions.forEach((position, i) => {
    // Perpendicular to the backbone
    const before = positions[Math.max(0, i - 1)];
    const after = positions[Math.min(positions.length - 1, i + 1)];
    const length = Math.hypot(after.x - before.x, after.y - before.y);
    const along = { x: (after.x - before.x) / length, y: (after.y - before.y) / length };
    [-1, 1].forEach((side, s) => {
      // Neighbouring side chains have a similar phase, so that they do not touch each other
      const phase = 0.35 * i + s * 2 + 0.3 * random();
      const sideChain = Array.from({ length: 7 }, (_, k) => {
        const distance = 21 + 19 * k;
        const offset = 4.5 * (Math.sin(phase + 0.9 * (k + 1)) - Math.sin(phase));
        return {
          x: position.x - along.y * side * distance + along.x * offset,
          y: position.y + along.x * side * distance + along.y * offset,
        };
      });
      builder.addChain(sideChain, sideChainStyles[s], backbone[i]);
    });
  });
  return builder.build();
}

function buildStar(canvasSize: Point): SerializedState {
  const builder = new ExampleBuilder(canvasSize);
  const core = builder.addBead(CENTER, { radius: 17, ...DARK });
  const colors = [BLUE, ORANGE, GREEN, RED, PURPLE, TEAL];
  colors.forEach((color, arm) => {
    const startAngle = (2 * Math.PI * arm) / colors.length;
    const curve = (t: number): Point => {
      const distance = 31 + 154 * t;
      const angle = startAngle + 0.9 * t * t;
      return {
        // Wider than high, like the canvas
        x: CENTER.x + 1.3 * distance * Math.cos(angle),
        y: CENTER.y + distance * Math.sin(angle),
      };
    };
    builder.addChain(placeAlongCurve(curve, 10), { radius: 8.5, ...color }, core);
  });
  return builder.build();
}

/** The examples, in the order in which to show them */
export const EXAMPLES: readonly Example[] = [
  {
    id: "linear-chain",
    title: "Linear chain",
    description: "A single coiled bead-spring chain.",
    build: buildLinearChain,
  },
  {
    id: "network",
    title: "Polymer network",
    description: "Strands joined by crosslinks with four strands each, including dangling ends.",
    build: buildNetwork,
  },
  {
    id: "bottlebrush",
    title: "Bottlebrush",
    description: "A backbone with two densely grafted side chains on every bead.",
    build: buildBottlebrush,
  },
  {
    id: "star",
    title: "Star polymer",
    description: "Six arms of equal length attached to a common core.",
    build: buildStar,
  },
];

/**
 * Draw a small preview of an example, without touching the graph of the application
 *
 * @param width - The width of the preview in pixels. The height follows from the aspect ratio.
 * @returns the markup of an SVG with transparent background
 */
export function renderExampleThumbnail(example: Example, width: number = 220): string {
  const canvasSize = { ...REFERENCE_SIZE };
  const graph = new Graph();
  graph.fromJSON(example.build(canvasSize).graph);
  const ctx = new SVGCanvasRenderingContext2D(canvasSize.x, canvasSize.y);

  // Lines look up the canvas size to decide whether they cross its boundary
  const settings = GlobalSettings.instance;
  const originalCanvasSize = settings.canvasSize;
  settings.canvasSize = canvasSize;
  try {
    graph.toDrawables().forEach((drawable) => drawable.draw(ctx));
  } finally {
    settings.canvasSize = originalCanvasSize;
  }

  const height = Math.round((width * canvasSize.y) / canvasSize.x);
  return ctx.toMarkup(`${width}`, `${height}`);
}
