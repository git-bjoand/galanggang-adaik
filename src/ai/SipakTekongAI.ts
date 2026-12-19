import * as EasyStarNS from 'easystarjs';
import {
  canSeeTarget,
  distanceBetween,
  hasLineOfSight,
  isAudible,
  normalizeAngle,
  type Vec2,
} from './LineOfSight';

export type SeekerState = 'PATROL' | 'INVESTIGATE' | 'CHASE' | 'SEARCH_LAST_KNOWN';
export type HiderState = 'MOVE_TO_HIDE' | 'HIDING' | 'FLEE';
export type SipakRole = 'SEEKER' | 'HIDER';

export interface AIPerceptionInput {
  targetPos: Vec2;
  targetSprinting: boolean;
  deltaMs: number;
  nowMs: number;
}

export interface AIUpdateResult {
  vx: number;
  vy: number;
  facingRad: number;
  state: SeekerState | HiderState;
  bubble: '' | '?' | '!';
  path: Vec2[];
  canSeeTarget: boolean;
  heardTarget: boolean;
}

interface PatrolWaypoint {
  pos: Vec2;
  lastVisitedAt: number;
}

interface EasyStarInstance extends EasyStarNS.js {
  enableSync?: () => void;
}

const VISION_RANGE = 160;
const VISION_FOV_DEG = 70;
const HEARING_RADIUS = 90;

const SPEED_PATROL = 82;
const SPEED_INVESTIGATE = 90;
const SPEED_CHASE = 112;
const SPEED_SEARCH = 104;
const SPEED_HIDE = 115;
const SPEED_FLEE = 126;

const LOSE_SIGHT_MS = 1500;
const INVESTIGATE_SCAN_MS = 2000;
const SEARCH_SCAN_MS = 3000;

const HIDER_PANIC_DIST = 80;
const HIDER_SAFE_DIST = 110;

const NODE_REACH_DIST = 10;
const FINAL_REACH_DIST = 14;
const CHASE_REPATH_MS = 200;
const FLEE_REPATH_MS = 550;

function createEasyStar(): EasyStarInstance {
  const ns = EasyStarNS as unknown as {
    js?: new () => EasyStarInstance;
    default?: { js?: new () => EasyStarInstance };
  };
  const Ctor = ns.js ?? ns.default?.js;
  if (!Ctor) {
    throw new Error('Failed to resolve EasyStar.js constructor');
  }
  return new Ctor();
}

export class SipakTekongAI {
  private role: SipakRole;
  private pos: Vec2;
  private facingRad = Math.PI / 2;
  private state: SeekerState | HiderState;
  private bubble: '' | '?' | '!' = '';

  private readonly collisionGrid: number[][];
  private readonly losGrid: number[][];
  private readonly tileSize: number;
  private readonly rows: number;
  private readonly cols: number;

  private readonly patrolWaypoints: PatrolWaypoint[];
  private readonly hidingNodes: Vec2[];
  private readonly easystar: EasyStarInstance;

  private currentPath: Vec2[] = [];
  private activeWaypointIndex = -1;
  private activeHidingNodeIndex = -1;

  // Seeker memory (strictly perception-populated — never live targetPos unless visible!)
  private investigatePos: Vec2 | null = null;
  private lastKnownPos: Vec2 | null = null;
  private lastSeenMs = -Infinity;
  private timeSinceSeenMs = 0;
  private lastChaseRepathMs = -Infinity;

  // Scanning timers for INVESTIGATE / SEARCH_LAST_KNOWN / HIDING
  private arrivedAtGoal = false;
  private scanTimerMs = 0;
  private scanBaseFacingRad = 0;

  // Hider timers
  private lastFleeRepathMs = -Infinity;

  constructor(
    role: SipakRole,
    startPos: Vec2,
    collisionGrid: number[][],
    losGrid: number[][],
    waypoints: Vec2[],
    hidingNodes: Vec2[],
    tileSize = 16,
  ) {
    this.role = role;
    this.pos = { x: startPos.x, y: startPos.y };
    this.collisionGrid = collisionGrid;
    this.losGrid = losGrid;
    this.tileSize = tileSize;
    this.rows = collisionGrid.length;
    this.cols = collisionGrid[0]?.length ?? 0;

    this.patrolWaypoints = waypoints.map((wp, idx) => ({
      pos: { x: wp.x, y: wp.y },
      // Slightly negative stagger ensures deterministic initial visitation order
      lastVisitedAt: -1_000_000 + idx,
    }));
    this.hidingNodes = hidingNodes.map((n) => ({ x: n.x, y: n.y }));

    this.easystar = createEasyStar();
    this.easystar.setGrid(this.collisionGrid);
    this.easystar.setAcceptableTiles([0]);
    this.easystar.enableDiagonals();
    this.easystar.disableCornerCutting();
    this.easystar.setIterationsPerCalculation(1000);
    this.easystar.enableSync?.();

    this.state = role === 'SEEKER' ? 'PATROL' : 'MOVE_TO_HIDE';
  }

  public setRole(role: SipakRole, resetPos?: Vec2): void {
    this.role = role;
    if (resetPos) {
      this.pos = { x: resetPos.x, y: resetPos.y };
    }
    this.state = role === 'SEEKER' ? 'PATROL' : 'MOVE_TO_HIDE';
    this.bubble = '';
    this.currentPath = [];
    this.activeWaypointIndex = -1;
    this.activeHidingNodeIndex = -1;
    this.investigatePos = null;
    this.lastKnownPos = null;
    this.lastSeenMs = -Infinity;
    this.timeSinceSeenMs = 0;
    this.lastChaseRepathMs = -Infinity;
    this.arrivedAtGoal = false;
    this.scanTimerMs = 0;
    this.lastFleeRepathMs = -Infinity;

    for (let i = 0; i < this.patrolWaypoints.length; i++) {
      this.patrolWaypoints[i].lastVisitedAt = -1_000_000 + i;
    }
  }

  public setPosition(x: number, y: number): void {
    this.pos.x = x;
    this.pos.y = y;
  }

  public getPosition(): Vec2 {
    return { x: this.pos.x, y: this.pos.y };
  }

  public getFacingRad(): number {
    return this.facingRad;
  }

  public getState(): SeekerState | HiderState {
    return this.state;
  }

  public getCurrentPath(): Vec2[] {
    return this.currentPath.map((p) => ({ x: p.x, y: p.y }));
  }

  public getVisionParams(): { range: number; fovDeg: number; hearingRadius: number } {
    return {
      range: VISION_RANGE,
      fovDeg: VISION_FOV_DEG,
      hearingRadius: HEARING_RADIUS,
    };
  }

  public update(input: AIPerceptionInput): AIUpdateResult {
    const canSee = canSeeTarget(
      this.pos,
      this.facingRad,
      input.targetPos,
      this.losGrid,
      VISION_RANGE,
      VISION_FOV_DEG,
      this.tileSize,
    );
    const heard = isAudible(
      this.pos,
      input.targetPos,
      input.targetSprinting,
      HEARING_RADIUS,
    );

    let vx = 0;
    let vy = 0;

    if (this.role === 'SEEKER') {
      const move = this.updateSeeker(input, canSee, heard);
      vx = move.vx;
      vy = move.vy;
    } else {
      const move = this.updateHider(input, canSee);
      vx = move.vx;
      vy = move.vy;
    }

    // Advance internal position for headless simulation; Phaser physics overrides via setPosition()
    this.stepInternalPosition(vx, vy, input.deltaMs);

    return {
      vx,
      vy,
      facingRad: this.facingRad,
      state: this.state,
      bubble: this.bubble,
      path: this.getCurrentPath(),
      canSeeTarget: canSee,
      heardTarget: heard,
    };
  }

  // =========================================================================
  // SEEKER FSM (4 states: PATROL, INVESTIGATE, CHASE, SEARCH_LAST_KNOWN)
  // Strict non-cheating: NEVER reads live input.targetPos except via sensors!
  // =========================================================================

  private updateSeeker(
    input: AIPerceptionInput,
    canSee: boolean,
    heard: boolean,
  ): { vx: number; vy: number } {
    // 1. Vision sensor takes highest priority in every Seeker state
    if (canSee) {
      const prevState = this.state;
      this.state = 'CHASE';
      this.bubble = '!';
      const prevKnown = this.lastKnownPos;
      this.lastKnownPos = { x: input.targetPos.x, y: input.targetPos.y };
      this.lastSeenMs = input.nowMs;
      this.timeSinceSeenMs = 0;
      this.arrivedAtGoal = false;
      this.scanTimerMs = 0;

      const movedSignificantly =
        !prevKnown || distanceBetween(prevKnown, this.lastKnownPos) > 20;
      if (
        prevState !== 'CHASE' ||
        this.currentPath.length === 0 ||
        (movedSignificantly && input.nowMs - this.lastChaseRepathMs >= CHASE_REPATH_MS)
      ) {
        this.currentPath = this.computePath(this.pos, this.lastKnownPos);
        this.lastChaseRepathMs = input.nowMs;
      }

      return this.executeChaseMovement(true);
    }

    // 2. State-specific logic when target is NOT currently visible
    switch (this.state as SeekerState) {
      case 'CHASE': {
        // Target left vision cone: do NOT update lastKnownPos!
        this.timeSinceSeenMs += Math.max(0, input.deltaMs);
        const elapsedLost = Math.max(this.timeSinceSeenMs, input.nowMs - this.lastSeenMs);

        if (elapsedLost > LOSE_SIGHT_MS) {
          this.enterSearchLastKnown();
          return this.executeSearchLastKnown(input, heard);
        }

        // Still within grace window: keep pursuing lastKnownPos only
        this.bubble = '!';
        if (this.currentPath.length === 0 && this.lastKnownPos) {
          this.currentPath = this.computePath(this.pos, this.lastKnownPos);
        }
        return this.executeChaseMovement(false);
      }

      case 'SEARCH_LAST_KNOWN': {
        return this.executeSearchLastKnown(input, heard);
      }

      case 'INVESTIGATE': {
        if (heard) {
          // Snapshot new noise origin (still strictly sensor-triggered)
          const newNoise = { x: input.targetPos.x, y: input.targetPos.y };
          if (
            !this.investigatePos ||
            distanceBetween(this.investigatePos, newNoise) > 16
          ) {
            this.enterInvestigate(newNoise);
          }
        }
        return this.executeInvestigate(input);
      }

      case 'PATROL':
      default: {
        if (heard) {
          this.enterInvestigate({ x: input.targetPos.x, y: input.targetPos.y });
          return this.executeInvestigate(input);
        }
        return this.executePatrol(input);
      }
    }
  }

  private enterInvestigate(noiseOrigin: Vec2): void {
    this.state = 'INVESTIGATE';
    this.bubble = '?';
    this.investigatePos = { x: noiseOrigin.x, y: noiseOrigin.y };
    this.arrivedAtGoal = false;
    this.scanTimerMs = 0;
    this.currentPath = this.computePath(this.pos, this.investigatePos);
  }

  private enterSearchLastKnown(): void {
    this.state = 'SEARCH_LAST_KNOWN';
    this.bubble = '?';
    this.arrivedAtGoal = false;
    this.scanTimerMs = 0;
    this.scanBaseFacingRad = this.facingRad;
    if (this.lastKnownPos) {
      this.currentPath = this.computePath(this.pos, this.lastKnownPos);
    } else {
      this.currentPath = [];
    }
  }

  private enterPatrol(): void {
    this.state = 'PATROL';
    this.bubble = '';
    this.investigatePos = null;
    this.arrivedAtGoal = false;
    this.scanTimerMs = 0;
    this.currentPath = [];
    this.activeWaypointIndex = -1;
  }

  private executeChaseMovement(isCurrentlySeeing: boolean): { vx: number; vy: number } {
    if (!this.lastKnownPos) {
      this.enterPatrol();
      return { vx: 0, vy: 0 };
    }

    const distToKnown = distanceBetween(this.pos, this.lastKnownPos);

    // Direct steering at close range when clear of walls avoids tile-center zig-zag
    if (
      isCurrentlySeeing &&
      distToKnown < 52 &&
      hasLineOfSight(this.pos, this.lastKnownPos, this.collisionGrid, this.tileSize)
    ) {
      const dx = this.lastKnownPos.x - this.pos.x;
      const dy = this.lastKnownPos.y - this.pos.y;
      if (distToKnown > 2) {
        this.facingRad = Math.atan2(dy, dx);
        return {
          vx: (dx / distToKnown) * SPEED_CHASE,
          vy: (dy / distToKnown) * SPEED_CHASE,
        };
      }
      return { vx: 0, vy: 0 };
    }

    const vel = this.followPath(SPEED_CHASE);
    if (isCurrentlySeeing && distToKnown > 2) {
      // Keep eyes locked on visible target while rounding corners
      this.facingRad = Math.atan2(
        this.lastKnownPos.y - this.pos.y,
        this.lastKnownPos.x - this.pos.x,
      );
    }
    return vel;
  }

  private executeInvestigate(input: AIPerceptionInput): { vx: number; vy: number } {
    this.bubble = '?';
    if (!this.investigatePos) {
      this.enterPatrol();
      return { vx: 0, vy: 0 };
    }

    if (!this.arrivedAtGoal) {
      const dist = distanceBetween(this.pos, this.investigatePos);
      if (dist <= FINAL_REACH_DIST || this.currentPath.length === 0) {
        this.arrivedAtGoal = true;
        this.scanTimerMs = 0;
        this.scanBaseFacingRad = this.facingRad;
        this.currentPath = [];
      } else {
        return this.followPath(SPEED_INVESTIGATE);
      }
    }

    // Sweeping head left-right for 2000ms at the noise origin
    this.scanTimerMs += Math.max(0, input.deltaMs);
    this.facingRad = normalizeAngle(
      this.scanBaseFacingRad + Math.sin(this.scanTimerMs * 0.0052) * 1.15,
    );

    if (this.scanTimerMs >= INVESTIGATE_SCAN_MS) {
      this.enterPatrol();
    }
    return { vx: 0, vy: 0 };
  }

  private executeSearchLastKnown(
    input: AIPerceptionInput,
    heard: boolean,
  ): { vx: number; vy: number } {
    if (heard) {
      this.enterInvestigate({ x: input.targetPos.x, y: input.targetPos.y });
      return this.executeInvestigate(input);
    }

    this.bubble = '?';
    if (!this.lastKnownPos) {
      this.enterPatrol();
      return { vx: 0, vy: 0 };
    }

    if (!this.arrivedAtGoal) {
      const dist = distanceBetween(this.pos, this.lastKnownPos);
      if (dist <= FINAL_REACH_DIST || this.currentPath.length === 0) {
        this.arrivedAtGoal = true;
        this.scanTimerMs = 0;
        this.scanBaseFacingRad = this.facingRad;
        this.currentPath = [];
      } else {
        return this.followPath(SPEED_SEARCH);
      }
    }

    // Scanning area around last known position for 3000ms
    this.scanTimerMs += Math.max(0, input.deltaMs);
    this.facingRad = normalizeAngle(
      this.scanBaseFacingRad + Math.sin(this.scanTimerMs * 0.0044) * 1.4,
    );

    if (this.scanTimerMs >= SEARCH_SCAN_MS) {
      this.lastKnownPos = null;
      this.enterPatrol();
    }
    return { vx: 0, vy: 0 };
  }

  private executePatrol(input: AIPerceptionInput): { vx: number; vy: number } {
    this.bubble = '';
    if (this.patrolWaypoints.length === 0) {
      this.facingRad = normalizeAngle(this.facingRad + input.deltaMs * 0.0012);
      return { vx: 0, vy: 0 };
    }

    if (this.activeWaypointIndex < 0) {
      this.pickOldestWaypoint();
    }

    const active = this.patrolWaypoints[this.activeWaypointIndex];
    if (active) {
      const dist = distanceBetween(this.pos, active.pos);
      if (dist <= FINAL_REACH_DIST || this.currentPath.length === 0) {
        active.lastVisitedAt = input.nowMs;
        this.pickOldestWaypoint();
      }
    }

    return this.followPath(SPEED_PATROL);
  }

  private pickOldestWaypoint(): void {
    if (this.patrolWaypoints.length === 0) return;

    let bestIdx = -1;
    let oldestTime = Number.POSITIVE_INFINITY;

    for (let i = 0; i < this.patrolWaypoints.length; i++) {
      const wp = this.patrolWaypoints[i];
      if (
        this.patrolWaypoints.length > 1 &&
        i === this.activeWaypointIndex &&
        distanceBetween(this.pos, wp.pos) <= FINAL_REACH_DIST + 6
      ) {
        continue;
      }
      if (wp.lastVisitedAt < oldestTime) {
        oldestTime = wp.lastVisitedAt;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) bestIdx = 0;
    this.activeWaypointIndex = bestIdx;
    this.currentPath = this.computePath(this.pos, this.patrolWaypoints[bestIdx].pos);
  }

  // =========================================================================
  // HIDER FSM (3 states: MOVE_TO_HIDE, HIDING, FLEE)
  // =========================================================================

  private updateHider(
    input: AIPerceptionInput,
    seesSeeker: boolean,
  ): { vx: number; vy: number } {
    const distToSeeker = distanceBetween(this.pos, input.targetPos);
    const dangerTriggered = seesSeeker || distToSeeker < HIDER_PANIC_DIST;

    switch (this.state as HiderState) {
      case 'HIDING': {
        if (dangerTriggered) {
          this.enterFlee(input.targetPos, input.nowMs);
          return this.followPath(SPEED_FLEE);
        }

        // Stay hidden at node, scanning Vision Cone toward open approach / plaza
        this.bubble = '';
        this.scanTimerMs += Math.max(0, input.deltaMs);
        this.facingRad = normalizeAngle(
          this.scanBaseFacingRad + Math.sin(this.scanTimerMs * 0.0022) * 0.65,
        );
        return { vx: 0, vy: 0 };
      }

      case 'FLEE': {
        this.bubble = '!';
        const currentTarget =
          this.activeHidingNodeIndex >= 0
            ? this.hidingNodes[this.activeHidingNodeIndex]
            : null;

        // Re-evaluate escape node if Seeker cuts off our path
        if (
          currentTarget &&
          input.nowMs - this.lastFleeRepathMs >= FLEE_REPATH_MS &&
          distToSeeker < 110 &&
          distanceBetween(currentTarget, input.targetPos) < distToSeeker
        ) {
          this.enterFlee(input.targetPos, input.nowMs);
        }

        const reached =
          !currentTarget ||
          distanceBetween(this.pos, currentTarget) <= FINAL_REACH_DIST ||
          this.currentPath.length === 0;

        if (reached) {
          if (!seesSeeker && distToSeeker >= HIDER_SAFE_DIST) {
            this.enterHiding();
            return { vx: 0, vy: 0 };
          }
          // Still exposed or Seeker is close — pick another farthest safe hiding node
          this.enterFlee(input.targetPos, input.nowMs);
        }

        return this.followPath(SPEED_FLEE);
      }

      case 'MOVE_TO_HIDE':
      default: {
        if (dangerTriggered) {
          this.enterFlee(input.targetPos, input.nowMs);
          return this.followPath(SPEED_FLEE);
        }

        this.bubble = '';
        if (this.activeHidingNodeIndex < 0 || this.currentPath.length === 0) {
          this.chooseInitialHidingNode(input.targetPos);
        }

        const chosen =
          this.activeHidingNodeIndex >= 0
            ? this.hidingNodes[this.activeHidingNodeIndex]
            : null;

        if (!chosen) {
          this.enterHiding();
          return { vx: 0, vy: 0 };
        }

        if (distanceBetween(this.pos, chosen) <= FINAL_REACH_DIST) {
          this.enterHiding();
          return { vx: 0, vy: 0 };
        }

        return this.followPath(SPEED_HIDE);
      }
    }
  }

  private chooseInitialHidingNode(seekerPos: Vec2): void {
    if (this.hidingNodes.length === 0) {
      this.activeHidingNodeIndex = -1;
      this.currentPath = [];
      return;
    }

    let bestIdx = 0;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < this.hidingNodes.length; i++) {
      const node = this.hidingNodes[i];
      const occluded = !hasLineOfSight(seekerPos, node, this.losGrid, this.tileSize);
      const distFromSeeker = distanceBetween(seekerPos, node);
      const distFromSelf = distanceBetween(this.pos, node);

      // Strongly prioritize occluded nodes with healthy separation from Seeker
      let score = (occluded ? 1000 : 0) + distFromSeeker - distFromSelf * 0.25;
      if (distFromSeeker < 120) score -= 250;

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    this.activeHidingNodeIndex = bestIdx;
    this.currentPath = this.computePath(this.pos, this.hidingNodes[bestIdx]);
  }

  private enterFlee(seekerPos: Vec2, nowMs: number): void {
    this.state = 'FLEE';
    this.bubble = '!';
    this.lastFleeRepathMs = nowMs;

    if (this.hidingNodes.length === 0) {
      this.currentPath = [];
      return;
    }

    let bestIdx = 0;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < this.hidingNodes.length; i++) {
      const node = this.hidingNodes[i];
      if (
        this.hidingNodes.length > 1 &&
        i === this.activeHidingNodeIndex &&
        distanceBetween(this.pos, node) < 28
      ) {
        continue;
      }

      const occluded = !hasLineOfSight(seekerPos, node, this.losGrid, this.tileSize);
      const distFromSeeker = distanceBetween(seekerPos, node);
      // Flee picks the farthest safe HidingNode away from Seeker
      const score = distFromSeeker + (occluded ? 220 : 0);

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    this.activeHidingNodeIndex = bestIdx;
    this.currentPath = this.computePath(this.pos, this.hidingNodes[bestIdx]);
  }

  private enterHiding(): void {
    this.state = 'HIDING';
    this.bubble = '';
    this.currentPath = [];
    this.scanTimerMs = 0;
    this.scanBaseFacingRad = this.computeOpenLookDirection();
    this.facingRad = this.scanBaseFacingRad;
  }

  /**
   * Picks a natural watch direction from a hiding spot toward open approach / map center.
   */
  private computeOpenLookDirection(): number {
    const centerX = (this.cols * this.tileSize) / 2;
    const centerY = (this.rows * this.tileSize) / 2;
    const toCenter = Math.atan2(centerY - this.pos.y, centerX - this.pos.x);

    // Sample 8 directions and pick the one with longest clear LOS closest to map center
    let bestAngle = toCenter;
    let bestScore = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      let clearSteps = 0;
      for (let step = 1; step <= 6; step++) {
        const probe: Vec2 = {
          x: this.pos.x + Math.cos(angle) * step * this.tileSize,
          y: this.pos.y + Math.sin(angle) * step * this.tileSize,
        };
        if (hasLineOfSight(this.pos, probe, this.losGrid, this.tileSize)) {
          clearSteps = step;
        } else {
          break;
        }
      }
      const centerAlign = Math.cos(normalizeAngle(angle - toCenter));
      const score = clearSteps * 2 + centerAlign;
      if (score > bestScore) {
        bestScore = score;
        bestAngle = angle;
      }
    }

    return normalizeAngle(bestAngle);
  }

  // =========================================================================
  // A* PATHFINDING & MOVEMENT HELPERS
  // =========================================================================

  private followPath(speed: number): { vx: number; vy: number } {
    while (this.currentPath.length > 0) {
      const next = this.currentPath[0];
      const dist = distanceBetween(this.pos, next);
      const threshold = this.currentPath.length === 1 ? FINAL_REACH_DIST : NODE_REACH_DIST;
      if (dist <= threshold) {
        this.currentPath.shift();
      } else {
        const vx = ((next.x - this.pos.x) / dist) * speed;
        const vy = ((next.y - this.pos.y) / dist) * speed;
        this.facingRad = Math.atan2(vy, vx);
        return { vx, vy };
      }
    }
    return { vx: 0, vy: 0 };
  }

  private computePath(from: Vec2, to: Vec2): Vec2[] {
    if (this.rows === 0 || this.cols === 0) return [{ x: to.x, y: to.y }];

    const startTile = this.findNearestWalkableTile(
      Math.floor(from.x / this.tileSize),
      Math.floor(from.y / this.tileSize),
    );
    const endTile = this.findNearestWalkableTile(
      Math.floor(to.x / this.tileSize),
      Math.floor(to.y / this.tileSize),
    );

    if (!startTile || !endTile) return [];
    if (startTile.x === endTile.x && startTile.y === endTile.y) {
      return [{ x: to.x, y: to.y }];
    }

    let resolved = false;
    let rawPath: EasyStarNS.Point[] | null = null;

    this.easystar.findPath(
      startTile.x,
      startTile.y,
      endTile.x,
      endTile.y,
      (path) => {
        resolved = true;
        rawPath = path;
      },
    );

    // Synchronously pump EasyStar until resolved (bounded for safety)
    for (let i = 0; i < 12 && !resolved; i++) {
      this.easystar.calculate();
    }

    const found = rawPath as EasyStarNS.Point[] | null;
    if (!found || found.length === 0) {
      return [];
    }

    const worldPath: Vec2[] = [];
    // Skip index 0 (starting tile) so AI moves forward immediately without backtracking
    const startIdx = found.length > 1 ? 1 : 0;
    for (let i = startIdx; i < found.length; i++) {
      worldPath.push({
        x: (found[i].x + 0.5) * this.tileSize,
        y: (found[i].y + 0.5) * this.tileSize,
      });
    }
    return worldPath;
  }

  private isWalkableTile(tx: number, ty: number): boolean {
    if (ty < 0 || ty >= this.rows || tx < 0 || tx >= this.cols) return false;
    return this.collisionGrid[ty][tx] === 0;
  }

  private findNearestWalkableTile(tx: number, ty: number): Vec2 | null {
    const clampedX = Math.max(0, Math.min(this.cols - 1, tx));
    const clampedY = Math.max(0, Math.min(this.rows - 1, ty));
    if (this.isWalkableTile(clampedX, clampedY)) {
      return { x: clampedX, y: clampedY };
    }

    for (let r = 1; r <= 5; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = clampedX + dx;
          const ny = clampedY + dy;
          if (this.isWalkableTile(nx, ny)) {
            return { x: nx, y: ny };
          }
        }
      }
    }

    return null;
  }

  private stepInternalPosition(vx: number, vy: number, deltaMs: number): void {
    if (deltaMs <= 0 || (vx === 0 && vy === 0)) return;
    const dt = Math.min(deltaMs, 100) / 1000;
    const nextX = this.pos.x + vx * dt;
    const nextY = this.pos.y + vy * dt;

    if (
      this.isWalkableTile(
        Math.floor(nextX / this.tileSize),
        Math.floor(this.pos.y / this.tileSize),
      )
    ) {
      this.pos.x = nextX;
    }
    if (
      this.isWalkableTile(
        Math.floor(this.pos.x / this.tileSize),
        Math.floor(nextY / this.tileSize),
      )
    ) {
      this.pos.y = nextY;
    }
  }
}
