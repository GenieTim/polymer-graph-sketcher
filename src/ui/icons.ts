/** Outlines on a grid of 20 x 20 */
const PATHS = {
  select: "M5 3l10.5 6.3-4.6 1.3-2.4 4.2z",
  vertex: "M10 4.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z",
  edge: "M5 12.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM15 2.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM6.8 13.2l6.4-6.4",
  arrow: "M4 16L16 4M8.5 4H16v7.5",
  random_walk: "M2.5 14.5l4-7 3.5 6 3.5-9 4 6",
  eraser:
    "M9.5 16.5h7M4.1 11.1l6.9-6.9a1.5 1.5 0 0 1 2.1 0l3.1 3.1a1.5 1.5 0 0 1 0 2.1l-7.1 7.1H7.2l-3.1-3.2a1.5 1.5 0 0 1 0-2.2zM7.6 7.6l5.2 5.2",
  undo: "M7 4L3.5 7.5 7 11M3.5 7.5H12a4.5 4.5 0 0 1 0 9H8",
  redo: "M13 4l3.5 3.5L13 11M16.5 7.5H8a4.5 4.5 0 0 0 0 9h4",
  export: "M10 12.5V3.5M6.5 7L10 3.5 13.5 7M3.5 12.5v4h13v-4",
  panel: "M3 4h14v12H3zM12 4v12",
  plus: "M10 4.5v11M4.5 10h11",
  minus: "M4.5 10h11",
  close: "M5 5l10 10M15 5L5 15",
} as const;

export type IconName = keyof typeof PATHS;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

/**
 * Create an icon in the colour of the surrounding text. Hidden from screen readers, as the
 * element it belongs to needs a label anyway.
 */
export function createIcon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS(SVG_NAMESPACE, "svg");
  Object.entries({ viewBox: "0 0 20 20", class: "icon", "aria-hidden": "true" }).forEach(
    ([attribute, value]) => svg.setAttribute(attribute, value)
  );
  const path = document.createElementNS(SVG_NAMESPACE, "path");
  path.setAttribute("d", PATHS[name]);
  svg.append(path);
  return svg;
}
