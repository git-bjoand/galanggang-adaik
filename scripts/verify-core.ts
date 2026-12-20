import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

import {
  DAY_END_MINUTE,
  DAY_START_MINUTE,
  GameStateManager,
  REAL_MS_PER_GAME_MINUTE,
  STORAGE_KEY,
  deriveTimeOfDay,
  formatGameClock,
  formatRupiah,
} from '../src/state/GameState';
import {
  canSleepAtSurau,
  canStartActivity,
  getEffectiveClockCap,
  isStoryClockLocked,
} from '../src/data/timeRules';
import { getDayAtmosphere } from '../src/data/dayAtmosphere';
import { getFriendshipBehaviorTier, socialState } from '../src/state/SocialState';
import { ALL_NPC_IDS, getNpcLocation, getNpcsAtLocation } from '../src/data/npcSchedules';
import { MAIN_QUESTS } from '../src/data/mainQuests';
import { LANDIK_CURVES, landikPoint, landikStartQuality, landikAccuracy } from '../src/data/landikLogic';
import { SIDE_QUESTS } from '../src/data/sideQuests';
import {
  createShuffledKoaDeck,
  findWinningDiscardIndex,
  isWinningHand5,
  shouldTakeDiscard,
} from '../src/data/koaLogic';
import { QuestStateManager } from '../src/state/QuestState';
import {
  GRID_SIZE,
  LANDMARKS,
  TILE_SIZE,
  WORLD_SIZE,
  extractGrid,
  extractWaypoints,
  type Point,
  type TiledCollisionMap,
} from '../src/data/outdoorLayout';
import { CULTURE_ENTRIES, getCultureEntry } from '../src/data/cultureData';
import { CHARACTER_IDS } from '../src/data/characters';
import {
  canSeeTarget,
  hasLineOfSight,
  isAudible,
  isInVisionCone,
} from '../src/ai/LineOfSight';
import { SipakTekongAI } from '../src/ai/SipakTekongAI';
import { DIALOGUES } from '../src/data/dialogues';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  clear(): void {
    this.map.clear();
  }
  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
}

interface TestResult {
  name: string;
  passed: boolean;
  detail?: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, passed: true });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    const detail = err instanceof Error ? err.stack ?? err.message : String(err);
    results.push({ name, passed: false, detail });
    console.error(`[FAIL] ${name}\n${detail}`);
  }
}

// ============================================================================
// 1. GameStateManager Verification
// ============================================================================
runTest('GameStateManager: initial defaults & null storage safety', () => {
  const gs = new GameStateManager(null);
  assert.equal(gs.day, 1);
  assert.equal(gs.timeOfDay, 'PAGI');
  assert.equal(gs.minuteOfDay, DAY_START_MINUTE);
  assert.equal(gs.getFormattedClock(), '06:00');
  assert.equal(gs.money, 12450);
  assert.equal(gs.stamina, 100);
  assert.equal(gs.paddyState, 'IDLE');
  assert.equal(gs.paddyGrowthDay, 0);
  assert.deepEqual(gs.unlockedCultureIds, []);
  assert.equal(gs.highScores.sipakTekong, 0);
  assert.equal(gs.highScores.tariGelombang, 0);
  assert.equal(gs.highScores.pacuKabauBestTime, null);
  assert.equal(gs.highScores.landikWins, 0);
  assert.equal(gs.inventory.gabah, 0);
  assert.equal(gs.inventory.makananLapau, 1);
  assert.equal(formatRupiah(12450), 'Rp 12.450');
  assert.equal(formatRupiah(0), 'Rp 0');
});

runTest('GameStateManager: paddy state machine, sleepAtSurau, persistence & reload', () => {
  const storage = new MemoryStorage();
  const gs = new GameStateManager(storage);

  // Full paddy state machine: IDLE -> PLOWED -> PLANTED -> WATERED -> GROWING(1) -> GROWING(2) -> READY_TO_HARVEST
  assert.equal(gs.paddyState, 'IDLE');
  gs.setPaddyState('PLOWED');
  assert.equal(gs.paddyState, 'PLOWED');
  assert.equal(gs.paddyGrowthDay, 0);

  gs.setPaddyState('PLANTED');
  assert.equal(gs.paddyState, 'PLANTED');

  gs.setPaddyState('WATERED');
  assert.equal(gs.paddyState, 'WATERED');

  // Drain stamina and advance time before sleeping
  gs.consumeStamina(65);
  assert.equal(gs.stamina, 35);
  assert.equal(gs.advanceTimeOfDay(), 'SIANG');
  assert.equal(gs.advanceTimeOfDay(), 'SORE');
  assert.equal(gs.advanceTimeOfDay(), 'MALAM');

  // Sleep 1: WATERED -> GROWING (day 1), stamina=100, day=2, timeOfDay=PAGI
  gs.sleepAtSurau();
  assert.equal(gs.day, 2);
  assert.equal(gs.timeOfDay, 'PAGI');
  assert.equal(gs.stamina, 100);
  assert.equal(gs.paddyState, 'GROWING');
  assert.equal(gs.paddyGrowthDay, 1);

  // Sleep 2: GROWING(1) -> GROWING(2)
  gs.consumeStamina(40);
  gs.sleepAtSurau();
  assert.equal(gs.day, 3);
  assert.equal(gs.stamina, 100);
  assert.equal(gs.paddyState, 'GROWING');
  assert.equal(gs.paddyGrowthDay, 2);

  // Sleep 3: GROWING(2) -> READY_TO_HARVEST
  gs.sleepAtSurau();
  assert.equal(gs.day, 4);
  assert.equal(gs.paddyState, 'READY_TO_HARVEST');
  assert.equal(gs.paddyGrowthDay, 3);

  // Harvest & Rangkiang reward + activities + high scores + culture
  gs.addGabah(1);
  assert.equal(gs.inventory.gabah, 1);
  assert.equal(gs.consumeGabah(1), true);
  assert.equal(gs.inventory.gabah, 0);
  gs.addMoney(2500);
  assert.equal(gs.money, 14950);
  assert.equal(gs.spendMoney(500), true);
  assert.equal(gs.money, 14450);
  assert.equal(gs.spendMoney(999999), false);

  assert.equal(gs.unlockCulture('pakaian_adat'), true);
  assert.equal(gs.unlockCulture('pakaian_adat'), false);
  gs.setWearingAdatPreview(true);
  assert.equal(gs.markActivityDone('nanam_padi'), true);
  assert.equal(gs.recordSipakScore(450), true);
  assert.equal(gs.recordTariScore(3200), true);
  assert.equal(gs.recordPacuTime(18.42), true);
  assert.equal(gs.recordPacuTime(20.1), false); // slower time should not beat best
  gs.recordLandikWin();

  // Verify persisted JSON & clean reload
  const raw = storage.getItem(STORAGE_KEY);
  assert.ok(raw, 'Expected saved JSON in storage');
  const parsed = JSON.parse(raw);
  assert.equal(parsed.day, 4);
  assert.equal(parsed.paddyState, 'READY_TO_HARVEST');

  const reloaded = new GameStateManager(storage);
  assert.equal(reloaded.day, 4);
  assert.equal(reloaded.timeOfDay, 'PAGI');
  assert.equal(reloaded.stamina, 100);
  assert.equal(reloaded.money, 14450);
  assert.equal(reloaded.paddyState, 'READY_TO_HARVEST');
  assert.equal(reloaded.paddyGrowthDay, 3);
  assert.deepEqual(reloaded.unlockedCultureIds, ['pakaian_adat']);
  assert.equal(reloaded.wearingAdatPreview, true);
  assert.deepEqual(reloaded.completedActivities, ['nanam_padi']);
  assert.equal(reloaded.highScores.sipakTekong, 450);
  assert.equal(reloaded.highScores.tariGelombang, 3200);
  assert.equal(reloaded.highScores.pacuKabauBestTime, 18.42);
  assert.equal(reloaded.highScores.landikWins, 1);

  // Also test debug advancePaddyGrowth path
  reloaded.setPaddyState('WATERED');
  assert.equal(reloaded.advancePaddyGrowth(), 'GROWING');
  assert.equal(reloaded.paddyGrowthDay, 1);
  assert.equal(reloaded.advancePaddyGrowth(), 'GROWING');
  assert.equal(reloaded.paddyGrowthDay, 2);
  assert.equal(reloaded.advancePaddyGrowth(), 'READY_TO_HARVEST');
});

runTest('CultureData: 10 entries present with pakaian_adat preview flag', () => {
  assert.equal(CULTURE_ENTRIES.length, 10);
  const pakaian = getCultureEntry('pakaian_adat');
  assert.ok(pakaian);
  assert.equal(pakaian.hasAdatPreview, true);
  const requiredIds = [
    'pakaian_adat',
    'hero_hatta',
    'hero_bonjol',
    'hero_rasuna',
    'hero_rohana',
    'hero_agus_salim',
    'hero_sjahrir',
    'carano_sirih',
    'alat_musik',
    'tonggak_tuo',
  ];
  for (const id of requiredIds) {
    assert.ok(getCultureEntry(id), `Missing culture entry: ${id}`);
  }
});

// ============================================================================
// 2. LineOfSight Verification
// ============================================================================
runTest('LineOfSight: raycast wall occlusion vs open/river tiles', () => {
  // 16x16 tile grid (256x256px)
  const grid = Array.from({ length: 16 }, () => Array<number>(16).fill(0));
  // Vertical wall at tx=5, ty=2..8
  for (let ty = 2; ty <= 8; ty++) {
    grid[ty][5] = 1;
  }

  const from = { x: 3 * 16 + 8, y: 5 * 16 + 8 }; // tx=3, ty=5
  const behindWall = { x: 7 * 16 + 8, y: 5 * 16 + 8 }; // tx=7, ty=5
  const clearPath = { x: 3 * 16 + 8, y: 12 * 16 + 8 }; // tx=3, ty=12 (open/river=0)

  assert.equal(hasLineOfSight(from, behindWall, grid, 16), false, 'Wall tile (1) must block LOS');
  assert.equal(hasLineOfSight(from, clearPath, grid, 16), true, 'Open/river tiles (0) must allow LOS');
});

runTest('LineOfSight: isInVisionCone 160px range and 70-degree FOV', () => {
  const origin = { x: 200, y: 200 };
  const facingRight = 0; // +X

  // Range check (160px)
  assert.equal(isInVisionCone(origin, facingRight, { x: 360, y: 200 }, 160, 70), true, 'Exactly 160px straight ahead should be inside cone');
  assert.equal(isInVisionCone(origin, facingRight, { x: 361, y: 200 }, 160, 70), false, '161px should be outside 160px range');

  // 70-degree FOV => +/- 35 degrees
  const deg = (d: number) => (d * Math.PI) / 180;
  const dist = 100;
  assert.equal(
    isInVisionCone(origin, facingRight, { x: origin.x + Math.cos(deg(34)) * dist, y: origin.y + Math.sin(deg(34)) * dist }, 160, 70),
    true,
    '34 deg should be inside 70 deg FOV',
  );
  assert.equal(
    isInVisionCone(origin, facingRight, { x: origin.x + Math.cos(deg(-34)) * dist, y: origin.y + Math.sin(deg(-34)) * dist }, 160, 70),
    true,
    '-34 deg should be inside 70 deg FOV',
  );
  assert.equal(
    isInVisionCone(origin, facingRight, { x: origin.x + Math.cos(deg(36)) * dist, y: origin.y + Math.sin(deg(36)) * dist }, 160, 70),
    false,
    '36 deg should be outside 70 deg FOV',
  );
  assert.equal(
    isInVisionCone(origin, facingRight, { x: origin.x - 40, y: origin.y }, 160, 70),
    false,
    'Target directly behind must be outside vision cone',
  );
});

runTest('LineOfSight: isAudible requires sprinting within 90px', () => {
  const origin = { x: 200, y: 200 };
  assert.equal(isAudible(origin, { x: 210, y: 200 }, false, 90), false, 'Not sprinting at 10px must NOT be audible');
  assert.equal(isAudible(origin, { x: 210, y: 200 }, true, 90), true, 'Sprinting at 10px must be audible');
  assert.equal(isAudible(origin, { x: 290, y: 200 }, true, 90), true, 'Sprinting at 90px must be audible');
  assert.equal(isAudible(origin, { x: 291, y: 200 }, true, 90), false, 'Sprinting at 91px must NOT be audible');
});

// ============================================================================
// 3. SipakTekongAI FSM Verification (Seeker & Hider)
// ============================================================================
runTest('SipakTekongAI (Seeker): PATROL -> INVESTIGATE -> CHASE -> SEARCH_LAST_KNOWN', () => {
  // 30x30 walkable arena with a central wall divider at tx=15, ty=8..18
  const grid = Array.from({ length: 30 }, () => Array<number>(30).fill(0));
  for (let ty = 8; ty <= 18; ty++) {
    grid[ty][15] = 1;
  }

  const startPos = { x: 10 * 16 + 8, y: 12 * 16 + 8 }; // (168, 200)
  // Put patrol waypoints directly to the right-down so Seeker starts moving right (+X)
  const waypoints = [
    { x: 13 * 16 + 8, y: 12 * 16 + 8 },
    { x: 10 * 16 + 8, y: 22 * 16 + 8 },
  ];
  const hidingNodes = [{ x: 22 * 16 + 8, y: 12 * 16 + 8 }];

  const ai = new SipakTekongAI('SEEKER', startPos, grid, grid, waypoints, hidingNodes, 16);
  assert.equal(ai.getState(), 'PATROL');

  // Step 1: First tick puts Seeker moving toward waypoint 0 (+X, facing ~0 rad).
  // Place silent player behind Seeker (to the left, outside vision cone, 48px away, not sprinting).
  let now = 1000;
  let res = ai.update({
    targetPos: { x: startPos.x - 48, y: startPos.y },
    targetSprinting: false,
    deltaMs: 50,
    nowMs: now,
  });
  assert.equal(res.state, 'PATROL', 'Seeker must stay in PATROL when player walks silently outside cone');
  assert.equal(res.canSeeTarget, false);
  assert.equal(res.heardTarget, false);
  assert.equal(res.bubble, '');

  // Step 2: Player sprints behind Seeker within 90px -> INVESTIGATE ('?')
  now += 50;
  const posNow = ai.getPosition();
  res = ai.update({
    targetPos: { x: posNow.x - 50, y: posNow.y },
    targetSprinting: true,
    deltaMs: 50,
    nowMs: now,
  });
  assert.equal(res.state, 'INVESTIGATE', 'Seeker must transition to INVESTIGATE on sprint within 90px');
  assert.equal(res.bubble, '?');
  assert.equal(res.heardTarget, true);

  // Step 3: Put player directly along Seeker's current facing direction within 100px with clear LOS -> CHASE ('!')
  const curPos = ai.getPosition();
  const face = ai.getFacingRad();
  const visibleTarget = {
    x: curPos.x + Math.cos(face) * 80,
    y: curPos.y + Math.sin(face) * 80,
  };
  assert.equal(canSeeTarget(curPos, face, visibleTarget, grid, 160, 70, 16), true);

  now += 50;
  res = ai.update({
    targetPos: visibleTarget,
    targetSprinting: false,
    deltaMs: 50,
    nowMs: now,
  });
  assert.equal(res.state, 'CHASE', 'Seeker must transition to CHASE when target visible in cone with clear LOS');
  assert.equal(res.bubble, '!');
  assert.equal(res.canSeeTarget, true);

  // Step 4: Target disappears behind wall (far side tx=20, ty=12) — silent.
  // Within <= 1.5s grace window, still CHASE; after > 1.5s -> SEARCH_LAST_KNOWN
  const hiddenTarget = { x: 20 * 16 + 8, y: 12 * 16 + 8 };
  now += 500;
  res = ai.update({
    targetPos: hiddenTarget,
    targetSprinting: false,
    deltaMs: 500,
    nowMs: now,
  });
  assert.equal(res.state, 'CHASE', 'Within 1.5s grace period Seeker stays in CHASE');

  // Advance past 1500ms total without sight
  now += 1200;
  res = ai.update({
    targetPos: hiddenTarget,
    targetSprinting: false,
    deltaMs: 1200,
    nowMs: now,
  });
  assert.equal(res.state, 'SEARCH_LAST_KNOWN', 'Seeker must transition to SEARCH_LAST_KNOWN after losing sight > 1.5s');
  assert.equal(res.bubble, '?');
});

runTest('SipakTekongAI (Hider): picks occluded node from Seeker and flees when Seeker < 80px', () => {
  // 30x30 arena with a thick wall at tx=15, ty=4..25
  const grid = Array.from({ length: 30 }, () => Array<number>(30).fill(0));
  for (let ty = 4; ty <= 25; ty++) {
    grid[ty][15] = 1;
  }

  const seekerPos = { x: 8 * 16 + 8, y: 15 * 16 + 8 }; // (136, 248) left of wall
  const hiderStart = { x: 20 * 16 + 8, y: 15 * 16 + 8 }; // (328, 248) right of wall (already occluded from seeker)

  const exposedNode = { x: 12 * 16 + 8, y: 15 * 16 + 8 }; // left of wall — visible to seeker
  const occludedNode = { x: 22 * 16 + 8, y: 15 * 16 + 8 }; // right of wall — occluded from seeker
  const farOccludedNode = { x: 25 * 16 + 8, y: 24 * 16 + 8 }; // far escape node

  assert.equal(hasLineOfSight(seekerPos, exposedNode, grid, 16), true);
  assert.equal(hasLineOfSight(seekerPos, occludedNode, grid, 16), false);

  const ai = new SipakTekongAI(
    'HIDER',
    hiderStart,
    grid,
    grid,
    [],
    [exposedNode, occludedNode, farOccludedNode],
    16,
  );
  assert.equal(ai.getState(), 'MOVE_TO_HIDE');

  let now = 1000;
  let res = ai.update({
    targetPos: seekerPos,
    targetSprinting: false,
    deltaMs: 50,
    nowMs: now,
  });
  assert.equal(res.state, 'MOVE_TO_HIDE');
  assert.ok(res.path.length > 0, 'Hider should compute an A* path to an occluded hiding node');
  const destination = res.path[res.path.length - 1];
  assert.equal(
    hasLineOfSight(seekerPos, destination, grid, 16),
    false,
    'Hider must choose a hiding node occluded from Seeker',
  );

  // Step until Hider reaches HIDING state
  for (let i = 0; i < 120 && ai.getState() === 'MOVE_TO_HIDE'; i++) {
    now += 100;
    res = ai.update({
      targetPos: seekerPos,
      targetSprinting: false,
      deltaMs: 100,
      nowMs: now,
    });
  }
  assert.equal(ai.getState(), 'HIDING', 'Hider should enter HIDING upon reaching occluded node');

  // Now move Seeker within < 80px (e.g. 60px away) -> Hider must FLEE ('!')
  const hPos = ai.getPosition();
  now += 50;
  res = ai.update({
    targetPos: { x: hPos.x - 60, y: hPos.y },
    targetSprinting: false,
    deltaMs: 50,
    nowMs: now,
  });
  assert.equal(res.state, 'FLEE', 'Hider must transition to FLEE when Seeker gets < 80px');
  assert.equal(res.bubble, '!');
});

// ============================================================================
// 4. Outdoor Collision Map & BFS Reachability Verification
// ============================================================================
runTest('outdoor-collision.json: 64x64 grid, walkable landmarks/waypoints/hiding nodes, BFS reachability & LOS over river/sawah', () => {
  const mapPath = path.join(ROOT, 'public', 'assets', 'maps', 'outdoor-collision.json');
  assert.ok(fs.existsSync(mapPath), `Map file not found at ${mapPath}`);
  const mapJson = JSON.parse(fs.readFileSync(mapPath, 'utf-8')) as TiledCollisionMap;

  assert.equal(mapJson.width, GRID_SIZE);
  assert.equal(mapJson.height, GRID_SIZE);
  assert.equal(mapJson.tilewidth, TILE_SIZE);
  assert.equal(mapJson.tileheight, TILE_SIZE);
  assert.equal(mapJson.width * mapJson.tilewidth, WORLD_SIZE);

  const collisionGrid = extractGrid(mapJson, 'collision');
  const losGrid = extractGrid(mapJson, 'los_occluder');
  assert.equal(collisionGrid.length, 64);
  assert.equal(losGrid.length, 64);
  for (let y = 0; y < 64; y++) {
    assert.equal(collisionGrid[y].length, 64);
    assert.equal(losGrid[y].length, 64);
  }

  // Verify sawah basin is collision=1 (or partially blocked) AND los_occluder=0 (transparent to vision!)
  const sawahCenterTx = Math.floor((LANDMARKS.sawahRect.x + LANDMARKS.sawahRect.w / 2) / TILE_SIZE);
  const sawahCenterTy = Math.floor((LANDMARKS.sawahRect.y + LANDMARKS.sawahRect.h / 2) / TILE_SIZE);
  assert.equal(collisionGrid[sawahCenterTy][sawahCenterTx], 1, 'Sawah basin center should block walking');
  assert.equal(losGrid[sawahCenterTy][sawahCenterTx], 0, 'Sawah basin must NOT occlude LOS (los_occluder === 0)');

  // Verify at least some river tiles exist with collision=1 and los_occluder=0
  let transparentBlockedTiles = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      if (collisionGrid[y][x] === 1 && losGrid[y][x] === 0) {
        transparentBlockedTiles++;
      }
    }
  }
  assert.ok(
    transparentBlockedTiles >= 50,
    `Expected river + sawah tiles with collision=1 and los_occluder=0, got ${transparentBlockedTiles}`,
  );

  // Helper to get tile coords
  const toTile = (p: Point) => ({
    tx: Math.floor(p.x / TILE_SIZE),
    ty: Math.floor(p.y / TILE_SIZE),
  });

  // Check EVERY point landmark in LANDMARKS sits on collision === 0
  const landmarkEntries: Array<[string, Point]> = [
    ['rumahGadangDoor', LANDMARKS.rumahGadangDoor],
    ['rumahGadangReturn', LANDMARKS.rumahGadangReturn],
    ['surauDoor', LANDMARKS.surauDoor],
    ['surauReturn', LANDMARKS.surauReturn],
    ['sawahInteract', LANDMARKS.sawahInteract],
    ['kincirAirInteract', LANDMARKS.kincirAirInteract],
    ['rangkiangInteract', LANDMARKS.rangkiangInteract],
    ['lapauInteract', LANDMARKS.lapauInteract],
    ['sipakTekongCenter', LANDMARKS.sipakTekongCenter],
    ['npcTari', LANDMARKS.npcTari],
    ['npcSipak', LANDMARKS.npcSipak],
    ['npcPacu', LANDMARKS.npcPacu],
    ['npcLandik', LANDMARKS.npcLandik],
    ['npcSilek', LANDMARKS.npcSilek],
    ['npcLapau', LANDMARKS.npcLapau],
    ['defaultSpawn', LANDMARKS.defaultSpawn],
  ];

  for (const [name, pt] of landmarkEntries) {
    const { tx, ty } = toTile(pt);
    assert.ok(tx >= 0 && tx < 64 && ty >= 0 && ty < 64, `Landmark ${name} out of bounds: (${tx},${ty})`);
    assert.equal(
      collisionGrid[ty][tx],
      0,
      `Landmark ${name} at (${pt.x},${pt.y}) -> tile (${tx},${ty}) MUST be walkable (collision === 0)`,
    );
  }

  // Check patrol waypoints & hiding nodes
  const waypoints = extractWaypoints(mapJson, 'waypoint');
  const hidingNodes = extractWaypoints(mapJson, 'hiding');
  assert.ok(waypoints.length >= 10, `Expected >= 10 patrol waypoints, found ${waypoints.length}`);
  assert.ok(hidingNodes.length >= 10, `Expected >= 10 hiding nodes, found ${hidingNodes.length}`);

  waypoints.forEach((wp, i) => {
    const { tx, ty } = toTile(wp);
    assert.equal(
      collisionGrid[ty][tx],
      0,
      `Patrol waypoint #${i} at (${wp.x},${wp.y}) -> tile (${tx},${ty}) MUST be walkable`,
    );
  });

  hidingNodes.forEach((hn, i) => {
    const { tx, ty } = toTile(hn);
    assert.equal(
      collisionGrid[ty][tx],
      0,
      `Hiding node #${i} at (${hn.x},${hn.y}) -> tile (${tx},${ty}) MUST be walkable`,
    );
  });

  // 4-connected BFS from defaultSpawn (strictly 4-directional so no corner-clipping illusions)
  const spawnTile = toTile(LANDMARKS.defaultSpawn);
  const visited = new Set<string>();
  const key = (tx: number, ty: number) => `${tx},${ty}`;
  const queue: Array<[number, number]> = [[spawnTile.tx, spawnTile.ty]];
  visited.add(key(spawnTile.tx, spawnTile.ty));

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const [cx, cy] = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= 64 || ny < 0 || ny >= 64) continue;
      if (collisionGrid[ny][nx] !== 0) continue;
      const k = key(nx, ny);
      if (visited.has(k)) continue;
      visited.add(k);
      queue.push([nx, ny]);
    }
  }

  for (const [name, pt] of landmarkEntries) {
    const { tx, ty } = toTile(pt);
    assert.ok(
      visited.has(key(tx, ty)),
      `Landmark ${name} (${pt.x},${pt.y}) tile (${tx},${ty}) is NOT reachable via BFS from defaultSpawn`,
    );
  }

  waypoints.forEach((wp, i) => {
    const { tx, ty } = toTile(wp);
    assert.ok(
      visited.has(key(tx, ty)),
      `Patrol waypoint #${i} (${wp.x},${wp.y}) is NOT reachable via BFS from defaultSpawn`,
    );
  });

  hidingNodes.forEach((hn, i) => {
    const { tx, ty } = toTile(hn);
    assert.ok(
      visited.has(key(tx, ty)),
      `Hiding node #${i} (${hn.x},${hn.y}) is NOT reachable via BFS from defaultSpawn`,
    );
  });

  // Regression check: Lapau west dirt entrance corridor (tx=38..50, ty=48..49) must be 100% open
  for (let ty = 48; ty <= 49; ty++) {
    for (let tx = 38; tx <= 50; tx++) {
      assert.equal(
        collisionGrid[ty][tx],
        0,
        `Lapau west entrance tile (${tx},${ty}) MUST be walkable (collision === 0)`,
      );
    }
  }

  // Regression check: Gapura bamboo groves & upper roof sides are walkable behind like trees,
  // red pillar shafts (tx=52, 57 on ty=32..34) and stone/fence bases (ty=35) remain solid.
  for (let ty = 29; ty <= 34; ty++) {
    for (const tx of [47, 48, 49, 50, 51, 58, 59, 60, 61, 62]) {
      assert.equal(
        collisionGrid[ty][tx],
        0,
        `Gapura bamboo/tip tile (${tx},${ty}) MUST be walkable (collision === 0)`,
      );
    }
  }
  for (const ty of [32, 33, 34]) {
    for (const tx of [52, 57]) {
      assert.equal(
        collisionGrid[ty][tx],
        1,
        `Gapura red pillar tile (${tx},${ty}) MUST remain solid (collision === 1)`,
      );
    }
  }
  for (const tx of [47, 51, 52, 57, 58, 61]) {
    assert.equal(
      collisionGrid[35][tx],
      1,
      `Gapura fence/pillar base tile (${tx},35) MUST remain solid (collision === 1)`,
    );
  }

  // Smoke-run SipakTekongAI directly on the real outdoor map
  const realSeeker = new SipakTekongAI(
    'SEEKER',
    LANDMARKS.sipakTekongCenter,
    collisionGrid,
    losGrid,
    waypoints,
    hidingNodes,
    TILE_SIZE,
  );
  const seekerTick = realSeeker.update({
    targetPos: LANDMARKS.surauDoor,
    targetSprinting: false,
    deltaMs: 50,
    nowMs: 1000,
  });
  assert.equal(seekerTick.state, 'PATROL');
  assert.ok(seekerTick.path.length > 0, 'Real-map Seeker should find an A* patrol path');

  const realHider = new SipakTekongAI(
    'HIDER',
    LANDMARKS.defaultSpawn,
    collisionGrid,
    losGrid,
    waypoints,
    hidingNodes,
    TILE_SIZE,
  );
  const hiderTick = realHider.update({
    targetPos: LANDMARKS.sipakTekongCenter,
    targetSprinting: false,
    deltaMs: 50,
    nowMs: 1000,
  });
  assert.ok(hiderTick.path.length > 0, 'Real-map Hider should find an A* hiding path');
});

// ============================================================================
// 5. Tari Gelombang Beatmap Verification
// ============================================================================
runTest('tari-gelombang.json: non-empty, strictly ascending timeMs, valid lanes 0..3', () => {
  const beatmapPath = path.join(ROOT, 'public', 'assets', 'beatmaps', 'tari-gelombang.json');
  assert.ok(fs.existsSync(beatmapPath), `Beatmap file not found at ${beatmapPath}`);
  const beatmap = JSON.parse(fs.readFileSync(beatmapPath, 'utf-8')) as {
    bpm: number;
    durationMs: number;
    notes: Array<{ timeMs: number; lane: number; pitch: number; accent?: boolean }>;
  };

  assert.ok(typeof beatmap.bpm === 'number' && beatmap.bpm > 0, 'bpm must be positive');
  assert.ok(typeof beatmap.durationMs === 'number' && beatmap.durationMs > 0, 'durationMs must be positive');
  assert.ok(Array.isArray(beatmap.notes) && beatmap.notes.length > 0, 'notes must be non-empty');

  const usedLanes = new Set<number>();
  let prevTime = -1;
  for (let i = 0; i < beatmap.notes.length; i++) {
    const n = beatmap.notes[i];
    assert.ok(
      typeof n.timeMs === 'number' && Number.isFinite(n.timeMs) && n.timeMs > prevTime,
      `Note #${i} timeMs (${n.timeMs}) is not strictly ascending (prev=${prevTime})`,
    );
    assert.ok(
      n.timeMs <= beatmap.durationMs,
      `Note #${i} timeMs (${n.timeMs}) exceeds durationMs (${beatmap.durationMs})`,
    );
    assert.ok(
      Number.isInteger(n.lane) && n.lane >= 0 && n.lane <= 3,
      `Note #${i} lane (${n.lane}) must be an integer in 0..3`,
    );
    assert.ok(typeof n.pitch === 'number' && Number.isFinite(n.pitch), `Note #${i} pitch must be numeric`);
    usedLanes.add(n.lane);
    prevTime = n.timeMs;
  }

  assert.equal(usedLanes.size, 4, `Expected all 4 lanes (0..3) used, got ${[...usedLanes].join(',')}`);
});

// ============================================================================
// 5b. Dialog Script Verification (multi-turn, 2 speakers, >= 5 lines)
// ============================================================================
runTest('dialogues: every script has >=5 lines and at least 2 speakers', () => {
  const ids = Object.keys(DIALOGUES);
  assert.ok(ids.length >= 9, `Expected at least 9 dialog scripts, got ${ids.length}`);

  for (const id of ids) {
    const script = DIALOGUES[id];
    assert.ok(Array.isArray(script.lines), `${id}: lines must be an array`);
    assert.ok(
      script.lines.length >= 5,
      `${id}: expected >= 5 dialog lines, got ${script.lines.length}`,
    );

    const speakers = new Set<string>();
    for (let i = 0; i < script.lines.length; i++) {
      const line = script.lines[i];
      assert.ok(
        typeof line.speaker === 'string' && line.speaker.trim().length > 0,
        `${id} line #${i}: speaker must be a non-empty string`,
      );
      assert.ok(
        typeof line.text === 'string' && line.text.trim().length > 0,
        `${id} line #${i}: text must be a non-empty string`,
      );
      speakers.add(line.speaker.trim().toLowerCase());
    }
    assert.ok(
      speakers.size >= 2,
      `${id}: expected at least 2 distinct speakers, got ${[...speakers].join(', ')}`,
    );

    // The player character must actually reply in the conversation.
    assert.ok(
      speakers.has('rizal'),
      `${id}: Rizal must speak at least once (got ${[...speakers].join(', ')})`,
    );
  }
});

// ============================================================================
// 6. Animated Spritesheet & Map Asset Integrity Verification
// ============================================================================
function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 24, `PNG too small: ${filePath}`);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.subarray(0, 8).equals(pngSig), `Invalid PNG signature: ${filePath}`);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

runTest('assets/anim & spritesheets: valid PNG dimensions match PreloadScene frame configs', () => {
  const expectedSheets: Array<{ rel: string; width: number; height: number }> = [
    { rel: 'public/assets/rizal-sheet.png', width: 32 * 6, height: 48 * 5 },
    ...CHARACTER_IDS.map((id) => ({
      rel: `public/assets/characters/${id}-sheet.png`,
      width: 32 * 6,
      height: 48 * 5,
    })),
    { rel: 'public/assets/anim/flag-indo.png', width: 44 * 8, height: 52 },
    { rel: 'public/assets/anim/marawa-left.png', width: 36 * 8, height: 80 },
    { rel: 'public/assets/anim/marawa-right.png', width: 36 * 8, height: 80 },
    { rel: 'public/assets/anim/waterwheel.png', width: 84 * 8, height: 84 },
    { rel: 'public/assets/anim/waterfall.png', width: 44 * 4, height: 56 },
    { rel: 'public/assets/silat/rizal-silat-sheet.png', width: 96 * 6, height: 112 },
    { rel: 'public/assets/silat/mak-sati-silat-sheet.png', width: 96 * 6, height: 112 },
  ];

  for (const spec of expectedSheets) {
    const abs = path.join(ROOT, spec.rel);
    assert.ok(fs.existsSync(abs), `Missing spritesheet: ${spec.rel}`);
    const dims = readPngDimensions(abs);
    assert.equal(
      dims.width,
      spec.width,
      `${spec.rel} width expected ${spec.width}, got ${dims.width}`,
    );
    assert.equal(
      dims.height,
      spec.height,
      `${spec.rel} height expected ${spec.height}, got ${dims.height}`,
    );
  }

  const mapImg = path.join(ROOT, 'public', 'assets', 'outdoor-map.jpg');
  assert.ok(fs.existsSync(mapImg), 'Missing public/assets/outdoor-map.jpg');
  const stat = fs.statSync(mapImg);
  assert.ok(stat.size > 100_000, `outdoor-map.jpg unexpectedly small: ${stat.size} bytes`);
});

// ============================================================================
// 7. Transparent RGBA Occluder PNG Verification
// ============================================================================
function decodePngRgba(filePath: string): { width: number; height: number; rgba: Uint8Array } {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.length >= 33 && buf.subarray(0, 8).equals(pngSig), `Invalid PNG: ${filePath}`);

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  assert.equal(bitDepth, 8, `${filePath} must be 8-bit PNG`);
  assert.equal(colorType, 6, `${filePath} must be RGBA (colorType=6), got ${colorType}`);

  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const rgba = new Uint8Array(width * height * bpp);

  const paeth = (a: number, b: number, c: number): number => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    if (pa <= pb && pa <= pc) return a;
    if (pb <= pc) return b;
    return c;
  };

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = raw[rowStart];
    const outRow = y * stride;
    const prevRow = (y - 1) * stride;

    for (let x = 0; x < stride; x++) {
      const filt = raw[rowStart + 1 + x];
      const left = x >= bpp ? rgba[outRow + x - bpp] : 0;
      const up = y > 0 ? rgba[prevRow + x] : 0;
      const upLeft = y > 0 && x >= bpp ? rgba[prevRow + x - bpp] : 0;

      let recon = filt;
      if (filter === 1) recon = (filt + left) & 0xff;
      else if (filter === 2) recon = (filt + up) & 0xff;
      else if (filter === 3) recon = (filt + ((left + up) >> 1)) & 0xff;
      else if (filter === 4) recon = (filt + paeth(left, up, upLeft)) & 0xff;
      rgba[outRow + x] = recon;
    }
  }

  return { width, height, rgba };
}

runTest('assets/occluders: all occluder PNGs exist, are RGBA, and have transparent margins', () => {
  const specs: Array<{ name: string; width: number; height: number }> = [
    { name: 'occluder-rg-roof.png', width: 288, height: 130 },
    { name: 'occluder-surau-roof.png', width: 168, height: 118 },
    { name: 'occluder-flagpole.png', width: 16, height: 112 },
    { name: 'occluder-cart.png', width: 73, height: 58 },
    { name: 'occluder-gapura.png', width: 132, height: 88 },
    { name: 'occluder-rangkiang.png', width: 92, height: 98 },
    { name: 'occluder-lapau.png', width: 162, height: 70 },
    { name: 'occluder-bamboo-left.png', width: 50, height: 104 },
    { name: 'occluder-bamboo-right.png', width: 57, height: 106 },
    { name: 'occluder-coconut-well.png', width: 64, height: 104 },
  ];

  for (const spec of specs) {
    const abs = path.join(ROOT, 'public', 'assets', 'occluders', spec.name);
    assert.ok(fs.existsSync(abs), `Missing occluder PNG: ${spec.name}`);
    const { width, height, rgba } = decodePngRgba(abs);
    assert.equal(width, spec.width, `${spec.name} width mismatch`);
    assert.equal(height, spec.height, `${spec.name} height mismatch`);

    const total = width * height;
    let transparentCount = 0;
    let opaqueCount = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] === 0) transparentCount++;
      else opaqueCount++;
    }

    assert.equal(transparentCount + opaqueCount, total);
    assert.ok(
      transparentCount > 0,
      `${spec.name} must contain transparent (alpha=0) pixels (no opaque JPEG boxes!)`,
    );
    assert.ok(
      opaqueCount > 0,
      `${spec.name} must contain opaque pixels`,
    );

    // Flagpole left/right margins must be transparent so player is never sliced
    if (spec.name === 'occluder-flagpole.png') {
      const leftMidAlpha = rgba[(Math.floor(height / 2) * width + 0) * 4 + 3];
      const rightMidAlpha = rgba[(Math.floor(height / 2) * width + (width - 1)) * 4 + 3];
      assert.equal(leftMidAlpha, 0, 'Flagpole left margin pixel must be transparent');
      assert.equal(rightMidAlpha, 0, 'Flagpole right margin pixel must be transparent');
    }

    // Gapura bottom-center archway opening must be transparent
    if (spec.name === 'occluder-gapura.png') {
      const archAlpha = rgba[((height - 2) * width + Math.floor(width / 2)) * 4 + 3];
      assert.equal(archAlpha, 0, 'Gapura bottom-center archway must be transparent');
    }
  }
});

runTest('Real-time clock (30s = 1h), 10-min HUD snap, quest locks, activity windows & legacy migration', () => {
  assert.equal(REAL_MS_PER_GAME_MINUTE, 500);
  assert.equal(deriveTimeOfDay(10 * 60 + 59), 'PAGI');
  assert.equal(deriveTimeOfDay(11 * 60), 'SIANG');
  assert.equal(deriveTimeOfDay(14 * 60 + 59), 'SIANG');
  assert.equal(deriveTimeOfDay(15 * 60), 'SORE');
  assert.equal(deriveTimeOfDay(18 * 60 + 29), 'SORE');
  assert.equal(deriveTimeOfDay(18 * 60 + 30), 'MALAM');

  const storage = new MemoryStorage();
  const gs = new GameStateManager(storage);
  assert.equal(gs.minuteOfDay, 360);
  assert.equal(formatGameClock(369), '06:00');
  assert.equal(formatGameClock(370), '06:10');

  // 30 seconds real-time = +1 in-game hour (06:00 -> 07:00)
  const tick1h = gs.tickClock(30_000);
  assert.equal(tick1h.minuteChanged, true);
  assert.equal(gs.minuteOfDay, 420);
  assert.equal(gs.getFormattedClock(), '07:00');
  assert.equal(gs.timeOfDay, 'PAGI');

  // Cannot sleep in Surau during morning/day/afternoon (06:00..18:29) to prevent day-skip exploit
  assert.equal(canSleepAtSurau(gs).allowed, false);
  gs.setMinuteOfDay(18 * 60 + 29);
  assert.equal(canSleepAtSurau(gs).allowed, false);
  gs.setMinuteOfDay(18 * 60 + 30);
  assert.equal(canSleepAtSurau(gs).allowed, true);
  gs.setMinuteOfDay(420);
  gs.setQuestFlag('allow_early_sleep', true);
  assert.equal(canSleepAtSurau(gs).allowed, true);
  assert.equal(canSleepAtSurau(gs).bypassedByQuest, true);
  gs.setQuestFlag('allow_early_sleep', undefined);
  assert.equal(canSleepAtSurau(gs).allowed, false);

  // Activity windows in PAGI: tari_gelombang allowed, silek & sipak_tekong blocked without quest override
  assert.equal(canStartActivity('tari_gelombang', gs).allowed, true);
  assert.equal(canStartActivity('sipak_tekong', gs).allowed, false);
  assert.equal(canStartActivity('silek', gs).allowed, false);

  // Quest override unlocks silek in morning
  gs.setQuestFlag('silek_anytime', true);
  const silekOverride = canStartActivity('silek', gs);
  assert.equal(silekOverride.allowed, true);
  assert.equal(silekOverride.bypassedByQuest, true);
  gs.setQuestFlag('silek_anytime', undefined);

  // Story time cap prevents advancing past 10:30
  gs.setQuestFlag('storyTimeCapMinute', 10 * 60 + 30);
  assert.equal(getEffectiveClockCap(gs), 10 * 60 + 30);
  gs.advanceMinutes(300, getEffectiveClockCap(gs));
  assert.equal(gs.minuteOfDay, 10 * 60 + 30);
  assert.equal(isStoryClockLocked(gs), true);
  gs.setQuestFlag('storyTimeCapMinute', undefined);
  assert.equal(isStoryClockLocked(gs), false);

  // Advance into MALAM (19:00) -> Silek opens, Landik closes
  gs.setMinuteOfDay(19 * 60);
  assert.equal(gs.timeOfDay, 'MALAM');
  assert.equal(canStartActivity('silek', gs).allowed, true);
  assert.equal(canStartActivity('landik', gs).allowed, false);

  // Midnight pass-out -> sleepAtSurau(70), and waking at 06:00 immediately locks sleep again
  const hitEnd = gs.advanceMinutes(5 * 60, DAY_END_MINUTE);
  assert.equal(hitEnd.hitMidnight, true);
  assert.equal(gs.minuteOfDay, DAY_END_MINUTE);
  gs.sleepAtSurau(70);
  assert.equal(gs.day, 2);
  assert.equal(gs.minuteOfDay, DAY_START_MINUTE);
  assert.equal(gs.timeOfDay, 'PAGI');
  assert.equal(gs.stamina, 70);
  assert.equal(canSleepAtSurau(gs).allowed, false);

  // Legacy save migration (timeOfDay without minuteOfDay)
  const legacyStorage = new MemoryStorage();
  legacyStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ day: 3, timeOfDay: 'SORE', money: 5000, stamina: 80 }),
  );
  const migrated = new GameStateManager(legacyStorage);
  assert.equal(migrated.day, 3);
  assert.equal(migrated.timeOfDay, 'SORE');
  assert.equal(migrated.minuteOfDay, 16 * 60);
  assert.equal(migrated.getFormattedClock(), '16:00');
});

runTest('DayAtmosphere: orange-yellow morning, bright midday, amber afternoon, indigo night', () => {
  const dawn = getDayAtmosphere(6 * 60);
  const midMorning = getDayAtmosphere(8 * 60 + 30);
  const noon = getDayAtmosphere(13 * 60);
  const sore = getDayAtmosphere(17 * 60 + 30);
  const malam = getDayAtmosphere(21 * 60);

  assert.equal(dawn.color, 0xff9e3d);
  assert.ok(dawn.alpha > midMorning.alpha && midMorning.alpha > noon.alpha);
  assert.equal(midMorning.color, 0xffd966);
  assert.ok(sore.alpha > noon.alpha && sore.lanternAlpha > 0 && sore.fireflyAlpha > 0);
  assert.equal(malam.color, 0x141b44);
  assert.ok(malam.alpha > sore.alpha && malam.lanternAlpha > sore.lanternAlpha);
});

runTest('Fase 1 UI hygiene: no player-facing AI labels or Nadya Tanya Suku spoiler chip', () => {
  const uiSrc = fs.readFileSync(path.join(ROOT, 'src', 'scenes', 'UIScene.ts'), 'utf-8');
  for (const forbidden of ['AI Aktif', 'Ngobrol AI', 'Obrolan AI', 'Sipak Tekong (AI)', '? Tanya Suku']) {
    assert.equal(uiSrc.includes(forbidden), false, `Forbidden player-facing string found in UIScene.ts: ${forbidden}`);
  }
  const outdoorSrc = fs.readFileSync(path.join(ROOT, 'src', 'scenes', 'OutdoorScene.ts'), 'utf-8');
  assert.equal(outdoorSrc.includes('Main Sipak Tekong (AI)'), false);
  assert.equal(getFriendshipBehaviorTier(-30).label, 'Sinis / Benci');
  assert.equal(getFriendshipBehaviorTier(-0.6).label, 'Dingin / Kesal');
  assert.equal(getFriendshipBehaviorTier(10).label, 'Baru Kenal');
  assert.equal(getFriendshipBehaviorTier(35).label, 'Mulai Akrab');
  assert.equal(getFriendshipBehaviorTier(60).label, 'Dekat');
  assert.equal(getFriendshipBehaviorTier(90).label, 'Sangat Dekat');
  assert.equal(socialState.getAttitudeTier(-0.6).id, 'cold');
  assert.equal(socialState.getAttitudeTier(-30).id, 'hostile');
  socialState.resetAll();
  assert.equal(socialState.applyActivityBonus('uni_rahmi', 5).hasMet, false);
  assert.equal(socialState.applyGreetLocal('uni_rahmi', 'REPLIED').scoreDelta, 0);
  socialState.markMet('uni_rahmi');
  socialState.applyServerUpdate('uni_rahmi', { friendship: -0.6, dailyGain: 6 });
  const afterActivity = socialState.applyActivityBonus(
    'uni_rahmi',
    5.0,
    'Selesai latihan Tari Gelombang.',
    false,
  );
  assert.equal(afterActivity.friendship, -0.6, 'Repeatable activities cannot bypass daily cap');
  assert.equal(afterActivity.memories.includes('Selesai latihan Tari Gelombang.'), true);
  assert.equal(socialState.applyServerUpdate('anduang_ros', { friendship: -30, memoryWorthy: 'Rizal meminta maaf.' }).friendship, 0);
  assert.ok(socialState.getState('anduang_ros').memories.includes('Rizal meminta maaf.'));
  socialState.rememberConversation('uni_rahmi', 'Halo', 'Halo, Zal');
  assert.equal(socialState.getState('uni_rahmi').recentTurns?.length, 2);
  socialState.resetAll();
});

runTest('Fase 2 NPC schedules: all 17 NPCs uniquely assigned per phase, Tek Yanti outdoors', () => {
  assert.equal(ALL_NPC_IDS.length, 17);
  for (const tod of ['PAGI', 'SIANG', 'SORE', 'MALAM'] as const) {
    assert.equal(getNpcLocation('tek_yanti', tod), 'outdoor', 'Tek Yanti must be outdoors near Lapau');
    const seen = new Set<string>();
    for (const loc of ['outdoor', 'rumah_gadang', 'surau', 'lapau'] as const) {
      for (const npcId of getNpcsAtLocation(loc, tod)) {
        assert.equal(seen.has(npcId), false, `NPC ${npcId} duplicated at ${tod}`);
        seen.add(npcId);
      }
    }
    assert.equal(seen.size, 17, `Expected all 17 NPCs scheduled at ${tod}`);
  }
  assert.equal(getNpcLocation('mak_sati', 'MALAM', 18 * 60 + 30), 'outdoor', 'Mak Sati at Surau at 18:30');
  assert.equal(getNpcLocation('mak_sati', 'MALAM', 19 * 60 + 59), 'outdoor', 'Mak Sati at Surau until 19:59');
  assert.equal(getNpcLocation('mak_sati', 'MALAM', 20 * 60), 'lapau', 'Mak Sati moves to Lapau at 20:00');
  for (const minute of [18 * 60 + 30, 20 * 60]) {
    const seen = new Set<string>();
    for (const loc of ['outdoor', 'rumah_gadang', 'surau', 'lapau'] as const) {
      for (const npcId of getNpcsAtLocation(loc, 'MALAM', minute)) {
        assert.equal(seen.has(npcId), false, `NPC ${npcId} duplicated at minute ${minute}`);
        seen.add(npcId);
      }
    }
    assert.equal(seen.size, 17, `Expected all 17 NPCs scheduled at minute ${minute}`);
  }
});

runTest('Fase 3 30-day Main Quests (20), Side Quests (14), anti-speedrun & Carito Subuh separation', () => {
  assert.equal(MAIN_QUESTS.length, 20);
  assert.equal(SIDE_QUESTS.length, 14);

  const storage = new MemoryStorage();
  const qs = new QuestStateManager(storage);

  // Day 1: Carito Subuh does NOT consume Main Quest quota
  qs.markCaritoSubuhDone(1);
  assert.equal(qs.isCaritoDoneForDay(1), true);
  assert.ok(qs.getActiveMainQuest(1)?.id === 'mq_01_pulang_ka_nagari');

  // Cannot complete MQ2 on the same day after finishing MQ1
  qs.recordNpcMet('datuak_rajo_mudo');
  qs.recordNpcMet('anduang_ros');
  assert.equal(qs.evaluateMainQuestTriggers({ day: 1 }), null, 'Old introductions are not quest dialogue');
  qs.evaluateMainQuestTriggers({ day: 1, talkedNpcId: 'datuak_rajo_mudo' });
  const q1 = qs.evaluateMainQuestTriggers({ day: 1, talkedNpcId: 'anduang_ros' });
  assert.equal(q1?.id, 'mq_01_pulang_ka_nagari');
  assert.equal(qs.getActiveMainQuest(1), null, 'Max 1 main quest per day enforced');

  // Delay test: complete MQ2 on Day 8 -> MQ3 cannot open until Day 9
  qs.recordNpcMet('mak_sati');
  const q2 = qs.evaluateMainQuestTriggers({ day: 8, talkedNpcId: 'mak_sati' });
  assert.equal(q2?.id, 'mq_02_anak_surau');
  assert.equal(qs.getUnlockDayForQuest(MAIN_QUESTS[2]), 9, 'Next quest waits until day 9 after completing day 8');
  assert.equal(qs.getActiveMainQuest(8), null);
  assert.equal(qs.getActiveMainQuest(9)?.id, 'mq_03_kawan_baru');

  // Alek Nagari never unlocks before Day 30
  const alek = MAIN_QUESTS.find((q) => q.id === 'mq_19_hari_alek_nagari')!;
  assert.ok(qs.getUnlockDayForQuest(alek) >= 30);
  assert.equal(qs.acceptSideQuest('sq_diki_layangan', 9, () => 100), false);
  qs.recordNpcMet('rehan');
  assert.equal(qs.evaluateSideQuestTriggers({ day: 9, getFriendship: () => 100, completedActivityId: 'landik' }).length, 0);
  assert.equal(qs.acceptSideQuest('sq_diki_layangan', 9, () => 100), true);
  assert.equal(qs.evaluateSideQuestTriggers({ day: 9, getFriendship: () => 100, completedActivityId: 'landik' }).length, 1);
  assert.equal(qs.getSideQuestStatus('sq_diki_layangan'), 'READY');
  assert.ok(qs.completeSideQuest('sq_diki_layangan'));
  assert.equal(qs.completeSideQuest('sq_diki_layangan'), null);

  // Ending summary works safely
  assert.ok(qs.getEndingSummary(5, 200).length > 10);
});

runTest('Malandik timing and tracking, first harvest persists across reload', () => {
  assert.deepEqual(landikPoint(LANDIK_CURVES[0], 0), LANDIK_CURVES[0][0]);
  assert.deepEqual(landikPoint(LANDIK_CURVES[0], 1), LANDIK_CURVES[0][3]);
  assert.equal(landikStartQuality(0, 0), 1);
  assert.equal(landikStartQuality(-500, 0), 0);
  assert.equal(landikStartQuality(0, 40), 0);
  assert.equal(landikAccuracy(1, 2600, 2600), 100);
  assert.equal(landikAccuracy(0, 2600, 2600), 0);
  const storage = new MemoryStorage();
  const state = new GameStateManager(storage);
  state.setPaddyState('READY_TO_HARVEST');
  assert.equal(state.harvestPaddy(), 'first');
  const reloaded = new GameStateManager(storage);
  reloaded.setPaddyState('READY_TO_HARVEST');
  assert.equal(reloaded.harvestPaddy(), 'regular');
  assert.equal(reloaded.inventory.gabah, 2);
});

runTest('assets/heroes: all 6 Minangkabau hero portrait photos exist', () => {
  for (const heroId of [
    'hero_hatta',
    'hero_bonjol',
    'hero_rasuna',
    'hero_rohana',
    'hero_agus_salim',
    'hero_sjahrir',
  ]) {
    const abs = path.join(ROOT, 'public', 'assets', 'heroes', `${heroId}.jpg`);
    assert.ok(fs.existsSync(abs), `Missing hero photo: ${abs}`);
    const stat = fs.statSync(abs);
    assert.ok(stat.size > 4_000, `Hero photo unexpectedly small: ${heroId}.jpg (${stat.size} bytes)`);
  }
});

runTest('assets/prolog: optimized spritesheets and portraits exist with valid dimensions', () => {
  const specs: Array<{ rel: string; width: number; height: number }> = [
    { rel: 'public/assets/prolog/dodi-sheet.png', width: 192, height: 192 },
    { rel: 'public/assets/prolog/siti-sheet.png', width: 192, height: 192 },
    { rel: 'public/assets/prolog/mobil-sedan-sheet.png', width: 384, height: 384 },
    { rel: 'public/assets/prolog/dodi-portrait.png', width: 239, height: 512 },
    { rel: 'public/assets/prolog/dodi-portrait-stern.png', width: 241, height: 512 },
    { rel: 'public/assets/prolog/siti-portrait.png', width: 248, height: 512 },
  ];
  for (const s of specs) {
    const abs = path.join(ROOT, s.rel);
    assert.ok(fs.existsSync(abs), `Missing prolog asset: ${s.rel}`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, s.width, `${s.rel} width mismatch`);
    assert.equal(dims.height, s.height, `${s.rel} height mismatch`);
  }
});

runTest('KoaLogic & assets/koa: 36-card deck, win detection, discard AI & 9 PNG textures', () => {
  const deck = createShuffledKoaDeck(() => 0.42);
  assert.equal(deck.length, 36);
  const win5 = [
    { uid: 1, id: 'koa_0' as const },
    { uid: 2, id: 'koa_0' as const },
    { uid: 3, id: 'koa_0' as const },
    { uid: 4, id: 'koa_3' as const },
    { uid: 5, id: 'koa_3' as const },
  ];
  assert.equal(isWinningHand5(win5), true);
  assert.equal(
    findWinningDiscardIndex([...win5, { uid: 6, id: 'koa_8' as const }]),
    5,
    'Spare singleton should be picked to win Koa',
  );
  assert.equal(
    shouldTakeDiscard(win5.slice(0, 4), { uid: 9, id: 'koa_3' as const }),
    true,
  );
  for (let i = 0; i < 9; i++) {
    const abs = path.join(ROOT, 'public', 'assets', 'koa', `koa_${i}.png`);
    assert.ok(fs.existsSync(abs), `Missing koa card texture: koa_${i}.png`);
    const dims = readPngDimensions(abs);
    assert.equal(dims.width, 80);
    assert.equal(dims.height, 152);
  }
});

runTest('assets/title & save state detection: home screen assets exist, zero alpha holes, hasSavedProgress works', () => {
  const titleBg = path.join(ROOT, 'public', 'assets', 'title', 'title-bg.jpg');
  assert.ok(fs.existsSync(titleBg), 'Missing title asset: title-bg.jpg');
  const solidPngs = [
    { file: 'title-crest.png', points: [[344, 108], [240, 108], [448, 108], [344, 160], [618, 46], [656, 52], [700, 62]] },
    { file: 'btn-main.png', points: [[190, 24], [190, 57], [190, 90]] },
    { file: 'btn-lanjutkan.png', points: [[190, 24], [190, 57], [190, 90]] },
    { file: 'btn-mulai-baru.png', points: [[190, 24], [190, 57], [190, 90]] },
    { file: 'btn-pengaturan.png', points: [[190, 24], [190, 57], [190, 90]] },
    { file: 'btn-pengaturan-bot.png', points: [[190, 24], [190, 57], [190, 90]] },
    { file: 'btn-kredit.png', points: [[190, 24], [190, 57], [190, 90]] },
  ];
  for (const spec of solidPngs) {
    const abs = path.join(ROOT, 'public', 'assets', 'title', spec.file);
    assert.ok(fs.existsSync(abs), `Missing title asset: ${spec.file}`);
    const { width, rgba } = decodePngRgba(abs);
    for (const [x, y] of spec.points) {
      const alpha = rgba[(y * width + x) * 4 + 3];
      assert.ok(alpha >= 250, `Transparent hole detected in ${spec.file} at (${x},${y}): alpha=${alpha}`);
    }
  }
  const gs = new GameStateManager(new MemoryStorage());
  assert.equal(gs.hasSavedProgress(), false);
  gs.setQuestFlag('prologue_seen', true);
  assert.equal(gs.hasSavedProgress(), true);
  gs.reset();
  assert.equal(gs.hasSavedProgress(), false);
});

// ============================================================================
// Summary
// ============================================================================
const failed = results.filter((r) => !r.passed);
console.log(`\nSummary: ${results.length - failed.length}/${results.length} checks passed.`);
if (failed.length > 0) {
  process.exit(1);
}
