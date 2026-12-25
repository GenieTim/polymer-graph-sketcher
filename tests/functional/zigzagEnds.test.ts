/**
 * Functional tests for the ends of zig zag lines: a tooth too close to or beyond the end
 * of the line would give a sharp corner, which is drawn as a spike sticking out of the node
 */

import { describe, expect, it } from 'vitest';
import { Point } from '@/models';
import { Line } from '@/rendering/Line';
import { PartialLine } from '@/rendering/PartialLine';

const SPACING = 4;
const HEIGHT = 3;
const STRAIGHT = 1.5;

/** Get the corners of a horizontal line, relative to its start */
function getCorners(length: number, progress: number = 1): Point[] {
  const corners: Point[] = [];
  const record = (x: number, y: number) => corners.push(new Point(x, y));
  const ctx = {
    save() {}, restore() {}, beginPath() {}, translate() {}, rotate() {}, stroke() {},
    moveTo: record, lineTo: record,
  } as unknown as CanvasRenderingContext2D;
  const from = new Point(10, 10);
  const to = new Point(10 + length, 10);
  const line = progress === 1
    ? new Line(from, to, true, '#000', 2, SPACING, HEIGHT, STRAIGHT)
    : new PartialLine(from, to, progress, true, '#000', 2, SPACING, HEIGHT, STRAIGHT);
  line.draw(ctx);
  return corners;
}

/** The smallest angle between adjacent segments, in degrees */
function getSharpestAngle(corners: Point[]): number {
  let sharpest = 180;
  for (let i = 1; i < corners.length - 1; i++) {
    const [a, b, c] = corners.slice(i - 1, i + 2);
    const angle = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x));
    sharpest = Math.min(sharpest, (Math.min(angle, 2 * Math.PI - angle) * 180) / Math.PI);
  }
  return sharpest;
}

const lengths = Array.from({ length: 400 }, (_, i) => 0.5 + i * 0.13);
const regularAngle = 2 * Math.atan(SPACING / 2 / HEIGHT) * (180 / Math.PI);

describe('Zig zag line ends', () => {
  it('should have no corner sharper than the regular teeth, for any length', () => {
    lengths.forEach((length) => {
      expect(getSharpestAngle(getCorners(length)), `length ${length}`)
        .toBeGreaterThanOrEqual(regularAngle - 1e-6);
    });
  });

  it('should never go backwards, and end exactly at the end of the line', () => {
    lengths.forEach((length) => {
      const corners = getCorners(length);
      corners.slice(1).forEach((corner, i) => {
        expect(corner.x).toBeGreaterThanOrEqual(corners[i].x);
      });
      expect(corners[corners.length - 1].x).toBeCloseTo(length);
      expect(corners[corners.length - 1].y).toBe(0);
    });
  });

  it('should keep the regular teeth of long lines', () => {
    const teeth = getCorners(100).slice(2, -2);
    expect(teeth).toHaveLength(24);
    teeth.forEach((tooth, i) => {
      expect(tooth.x).toBe((i + 1) * SPACING);
      expect(tooth.y).toBe(i % 2 === 0 ? -HEIGHT : HEIGHT);
    });
  });

  it('should draw growing lines as the first part of the complete line', () => {
    const complete = getCorners(50.3);
    [0.01, 0.2, 0.5, 0.77, 0.96, 0.99].forEach((progress) => {
      const partial = getCorners(50.3, progress);
      expect(partial.slice(0, -1)).toEqual(complete.slice(0, partial.length - 1));
      expect(partial[partial.length - 1].x).toBeCloseTo(50.3 * progress);
    });
  });
});
