import type { Point } from "../models/Point";

/**
 * Get the distance between a point and the closest point of a straight line segment
 */
export function getDistanceToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const fraction =
    lengthSquared > 0
      ? ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared
      : 0;
  const closest = Math.min(1, Math.max(0, fraction));
  return Math.hypot(point.x - start.x - closest * dx, point.y - start.y - closest * dy);
}
