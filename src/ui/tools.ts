import type { DefaultStyle } from "../utils";

/**
 * A tool of the tool bar
 */
export interface Tool {
  /** The name of the interaction mode, and of the icon */
  mode: "select" | "vertex" | "edge" | "arrow" | "random_walk" | "eraser";
  label: string;
  /** The first one is shown */
  shortcuts: string[];
  /** What to do with it, in the status bar */
  hint: string;
  /** The kinds of items it draws, in their default style */
  creates: readonly (keyof DefaultStyle)[];
}

export const TOOLS: readonly Tool[] = [
  {
    mode: "select",
    label: "Select",
    shortcuts: ["S"],
    hint: "Click or drag a box to select, Shift adds. Double-click selects the whole chain. Drag to move.",
    creates: [],
  },
  {
    mode: "vertex",
    label: "Add vertex",
    shortcuts: ["V"],
    hint: "Click on the canvas to add a vertex.",
    creates: ["vertex"],
  },
  {
    mode: "edge",
    label: "Add edge",
    shortcuts: ["E"],
    hint: "Click a vertex, then the one to connect it to.",
    creates: ["edge"],
  },
  {
    mode: "arrow",
    label: "Add arrow",
    shortcuts: ["Shift+A"],
    hint: "Click the vertex where the arrow starts, then the one where it ends.",
    creates: ["arrow"],
  },
  {
    mode: "random_walk",
    label: "Add random walk",
    shortcuts: ["R"],
    hint: "Click where the random walk starts. Its settings are under Generate.",
    creates: ["vertex", "edge"],
  },
  {
    mode: "eraser",
    label: "Erase",
    shortcuts: ["X", "D", "L", "W"],
    hint: "Click a vertex, edge or arrow to delete it, or drag over several.",
    creates: [],
  },
];
