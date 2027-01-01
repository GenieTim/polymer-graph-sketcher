import type { Arrow, Edge, Node } from "../models";
import { Colour } from "./Colour";

/** The properties that make up the style of each kind of item */
export type VertexStyle = Pick<Node, "radius" | "strokeWidth" | "fillColor" | "strokeColor">;
export type EdgeStyle = Pick<Edge, "color" | "weight">;
export type ArrowStyle = Pick<Arrow, "color" | "width" | "headAtStart" | "headAtEnd">;

/**
 * The style of items that are drawn next, independent of what is selected
 */
export interface DefaultStyle {
  readonly vertex: VertexStyle;
  readonly edge: EdgeStyle;
  readonly arrow: ArrowStyle;
}

/**
 * Get the default style of a new session
 */
export function createDefaultStyle(): DefaultStyle {
  return {
    vertex: { radius: 5.5, strokeWidth: 3, fillColor: "#ffffff", strokeColor: "#000000" },
    edge: { color: "#000000", weight: 2 },
    arrow: { color: "#ff0000", width: 2, headAtStart: false, headAtEnd: true },
  };
}

/**
 * Validate the value of a style property or a similar setting. Lengths must be positive,
 * and colours are converted to the form that colour inputs support.
 *
 * @param value - The new value, e.g. from an input or a file
 * @param current - A valid value of the same property, which tells the expected type
 * @returns the value to use, or null if it is invalid
 */
export function parseStyleValue<T>(value: unknown, current: T): T | null {
  if (typeof value !== typeof current) {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? (value as T) : null;
  }
  return (typeof value === "string" ? Colour.toOpaqueHex(value) : value) as T | null;
}

/**
 * Copy a default style into another one, leaving out whatever is missing or invalid.
 * The target keeps its identity, as actions in the history refer to it.
 *
 * @param source - Another default style, or data from a file
 * @returns the target
 */
export function assignDefaultStyle(target: DefaultStyle, source: any): DefaultStyle {
  (Object.keys(target) as (keyof DefaultStyle)[]).forEach((section) => {
    const style = target[section] as Record<string, any>;
    Object.keys(style).forEach((property) => {
      style[property] =
        parseStyleValue(source?.[section]?.[property], style[property]) ?? style[property];
    });
  });
  return target;
}
