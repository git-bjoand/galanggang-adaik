export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Normalizes an angle in radians to the range [-PI, PI].
 */
export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Euclidean distance between two 2D points.
 */
export function distanceBetween(a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.hypot(dx, dy);
}

/**
 * Supercover DDA grid raycast (Amanatides & Woo) from `from` to `to`.
 * Returns false if any traversed tile has `losGrid[ty][tx] === 1` (or is out of bounds).
 * Zero Phaser dependency so it runs cleanly in both browser and Node unit tests.
 */
export function hasLineOfSight(
  from: Vec2,
  to: Vec2,
  losGrid: number[][],
  tileSize = 16,
): boolean {
  const rows = losGrid.length;
  if (rows === 0) return true;
  const cols = losGrid[0]?.length ?? 0;
  if (cols === 0 || tileSize <= 0) return true;

  const isBlocked = (tx: number, ty: number): boolean => {
    if (ty < 0 || ty >= rows || tx < 0 || tx >= cols) return true;
    return losGrid[ty][tx] === 1;
  };

  const x0 = from.x / tileSize;
  const y0 = from.y / tileSize;
  const x1 = to.x / tileSize;
  const y1 = to.y / tileSize;

  let tx = Math.floor(x0);
  let ty = Math.floor(y0);
  const endTx = Math.floor(x1);
  const endTy = Math.floor(y1);

  if (isBlocked(tx, ty)) return false;
  if (tx === endTx && ty === endTy) return true;

  const dx = x1 - x0;
  const dy = y1 - y0;

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Number.POSITIVE_INFINITY;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Number.POSITIVE_INFINITY;

  let tMaxX =
    stepX > 0
      ? (tx + 1 - x0) * tDeltaX
      : stepX < 0
        ? (x0 - tx) * tDeltaX
        : Number.POSITIVE_INFINITY;

  let tMaxY =
    stepY > 0
      ? (ty + 1 - y0) * tDeltaY
      : stepY < 0
        ? (y0 - ty) * tDeltaY
        : Number.POSITIVE_INFINITY;

  const maxSteps = Math.abs(endTx - tx) + Math.abs(endTy - ty) + 4;
  const EPS = 1e-9;

  for (let i = 0; i < maxSteps; i++) {
    if (tx === endTx && ty === endTy) {
      return !isBlocked(tx, ty);
    }

    if (Math.abs(tMaxX - tMaxY) <= EPS) {
      // Supercover: ray crosses an exact tile corner — check both orthogonal neighbors
      if (isBlocked(tx + stepX, ty) || isBlocked(tx, ty + stepY)) {
        return false;
      }
      tx += stepX;
      ty += stepY;
      tMaxX += tDeltaX;
      tMaxY += tDeltaY;
    } else if (tMaxX < tMaxY) {
      tx += stepX;
      tMaxX += tDeltaX;
    } else {
      ty += stepY;
      tMaxY += tDeltaY;
    }

    if (isBlocked(tx, ty)) {
      return false;
    }
  }

  return !isBlocked(endTx, endTy);
}

/**
 * Checks whether `target` lies within `origin`'s vision cone (distance <= range AND angular delta <= fovDeg / 2).
 */
export function isInVisionCone(
  origin: Vec2,
  facingRad: number,
  target: Vec2,
  range = 160,
  fovDeg = 70,
): boolean {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const distSq = dx * dx + dy * dy;
  if (distSq > range * range) return false;
  if (distSq < 1e-6) return true;

  const angleToTarget = Math.atan2(dy, dx);
  const delta = Math.abs(normalizeAngle(angleToTarget - facingRad));
  const halfFovRad = (fovDeg * Math.PI) / 360;
  return delta <= halfFovRad + 1e-9;
}

/**
 * Combined vision perception check: target must be inside the vision cone AND have unobstructed line of sight.
 */
export function canSeeTarget(
  origin: Vec2,
  facingRad: number,
  target: Vec2,
  losGrid: number[][],
  range = 160,
  fovDeg = 70,
  tileSize = 16,
): boolean {
  if (!isInVisionCone(origin, facingRad, target, range, fovDeg)) {
    return false;
  }
  return hasLineOfSight(origin, target, losGrid, tileSize);
}

/**
 * Hearing perception check: only triggers when target is actively sprinting AND within `radius` pixels.
 */
export function isAudible(
  origin: Vec2,
  target: Vec2,
  isTargetSprinting: boolean,
  radius = 90,
): boolean {
  if (!isTargetSprinting) return false;
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  return dx * dx + dy * dy <= radius * radius;
}
