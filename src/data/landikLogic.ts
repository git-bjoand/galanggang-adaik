type Point = { x: number; y: number };
type Curve = readonly [Point, Point, Point, Point];

export const LANDIK_CURVES: readonly Curve[] = [
  [{ x: 130, y: 220 }, { x: 190, y: 70 }, { x: 330, y: 70 }, { x: 445, y: 205 }],
  [{ x: 440, y: 205 }, { x: 310, y: 284 }, { x: 170, y: 78 }, { x: 100, y: 160 }],
  [{ x: 150, y: 155 }, { x: 410, y: 70 }, { x: 420, y: 285 }, { x: 155, y: 225 }],
  [{ x: 120, y: 240 }, { x: 210, y: 74 }, { x: 300, y: 282 }, { x: 458, y: 100 }],
  [{ x: 440, y: 110 }, { x: 285, y: 275 }, { x: 150, y: 70 }, { x: 95, y: 215 }],
  [{ x: 130, y: 200 }, { x: 455, y: 65 }, { x: 460, y: 285 }, { x: 160, y: 130 }],
];

export function landikPoint(curve: Curve, t: number): Point {
  const u = 1 - t;
  const weights = [u ** 3, 3 * u ** 2 * t, 3 * u * t ** 2, t ** 3];
  return curve.reduce((p, c, i) => ({ x: p.x + c.x * weights[i], y: p.y + c.y * weights[i] }), { x: 0, y: 0 });
}

export function landikStartQuality(errorMs: number, distance: number): number {
  return distance <= 27 && Math.abs(errorMs) <= 240 ? 1 - Math.abs(errorMs) / 300 : 0;
}

export function landikAccuracy(start: number, hit: number, total: number): number {
  return total > 0 && start > 0 ? Math.round(100 * (0.2 * start + 0.8 * Math.min(1, hit / total))) : 0;
}
