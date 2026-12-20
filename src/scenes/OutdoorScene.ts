import Phaser from 'phaser';
import {
  ActivityId,
  DAY_END_MINUTE,
  gameState,
} from '../state/GameState';
import { CharacterId } from '../data/characters';
import {
  LATE_NIGHT_WARNING_MINUTE,
  canStartActivity,
  getActivityDurationMinutes,
  getEffectiveClockCap,
  isStoryClockLocked,
} from '../data/timeRules';
import {
  LANDMARKS,
  Point,
  TILE_SIZE,
  TiledCollisionMap,
  WORLD_SIZE,
  extractGrid,
  extractWaypoints,
} from '../data/outdoorLayout';
import { audioEngine } from '../audio/AudioEngine';
import { DayAtmosphereOverlay } from '../ui/DayAtmosphereOverlay';
import { getNpcLocation, type NpcLocationId } from '../data/npcSchedules';
import { questState } from '../state/QuestState';
import { DIALOGUES, type DialogLine } from '../data/dialogues';
import {
  AIUpdateResult,
  SipakRole,
  SipakTekongAI,
} from '../ai/SipakTekongAI';
import { hasLineOfSight, normalizeAngle } from '../ai/LineOfSight';
import {
  NpcWanderAI,
  OUTDOOR_ACTIVITY_ZONES,
  OUTDOOR_NPC_SCHEDULES,
  OUTDOOR_NPC_SPEEDS,
  getNpcGreetingPack,
  type FacingDirection,
} from '../ai/NpcWanderAI';
import type { NpcId } from '../data/npcProfiles';
import { hasKnownIdentity, isFamilyNpc, socialState, type NpcSocialState } from '../state/SocialState';
import {
  applyMainQuestRewards,
  awardActivitySocialBonus,
} from '../state/rewardHelpers';
import { PrologueController, shouldRunPrologue } from './PrologueController';

interface OutdoorInitData {
  spawnX?: number;
  spawnY?: number;
}

interface InteractableDef {
  id: string;
  x: number;
  y: number;
  radius: number;
  promptYOffset?: number;
  getLabel: () => string;
  onInteract: () => void;
  disabledDuringSipak?: boolean;
}

interface RoofPatchSpec {
  key: string;
  x: number;
  y: number;
  depth: number;
}

interface RiverRipple {
  sprite: Phaser.GameObjects.Image;
  dist: number;
  speed: number;
  phase: number;
  lateralOffset: number;
}

interface SplashPuff {
  sprite: Phaser.GameObjects.Image;
  originX: number;
  originY: number;
  vx: number;
  vy: number;
  ageMs: number;
  lifeMs: number;
}

interface LanternGlow {
  sprite: Phaser.GameObjects.Image;
  phase: number;
  baseScale: number;
}

interface Firefly {
  sprite: Phaser.GameObjects.Image;
  homeX: number;
  homeY: number;
  radiusX: number;
  radiusY: number;
  speedX: number;
  speedY: number;
  phase: number;
  blinkSpeed: number;
}

interface NpcVisual {
  npcId: NpcId;
  interactableId: string;
  displayName: string;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  ai: NpcWanderAI;
  x: number;
  y: number;
  lastApproachRollMs: number;
  wasInGreetRange: boolean;
  lastGreetingText: string | null;
  lastGreetingAtMs: number;
  scheduledLocation?: NpcLocationId;
  doorway?: Point;
}

const NPC_DOORWAYS = {
  rumah_gadang: LANDMARKS.rumahGadangReturn,
  surau: LANDMARKS.surauReturn,
  lapau: LANDMARKS.lapauReturn,
};

interface ActiveGreetingBubble {
  npc: NpcVisual;
  text: string;
  container: Phaser.GameObjects.Container;
  hitArea: Phaser.GameObjects.Rectangle;
  timerFill: Phaser.GameObjects.Rectangle;
  timerMaxW: number;
  remainingMs: number;
  durationMs: number;
}

interface ReactionBubble {
  npc: NpcVisual;
  container: Phaser.GameObjects.Container;
  remainingMs: number;
}

interface SipakMatchState {
  active: boolean;
  playerRole: SipakRole;
  phase: 'COUNTDOWN' | 'ACTIVE';
  countdownSec: number;
  timeLeftSec: number;
  score: number;
  ai: SipakTekongAI;
  aiSprite: Phaser.Physics.Arcade.Sprite;
  aiBubbleText: Phaser.GameObjects.Text;
  aiStateLabel: Phaser.GameObjects.Text;
  lastAiState: string;
  aiTagAccumMs: number;
  lastResult: AIUpdateResult | null;
}

const WALK_SPEED = 92;
const SPRINT_SPEED = 140;
const KINCIR_HOLD_MS = 1500;
const SIPAK_COUNTDOWN_SEC = 8;
const SIPAK_DURATION_SEC = 60;
const SIPAK_TAG_DIST = 28;
const AI_AUTO_TAG_MS = 300;

// Lapis 1 Greeting constants (docs/social_ai_npc_roster.md Section 4)
const GREET_PROXIMITY_PX = 115;
const GREET_CLOSE_RADIUS_PX = 78;
const GREET_VIEW_HALF_FOV_RAD = (65 * Math.PI) / 180;
const GREET_CHANCE = 0.45;
const GREET_DURATION_MS = 4500;
const GREET_APPROACH_COOLDOWN_MS = 10_000;
const GREET_GLOBAL_COOLDOWN_MIN_MS = 60_000;
const GREET_GLOBAL_COOLDOWN_MAX_MS = 90_000;
const GREET_CONTINUITY_WINDOW_MS = 10_000;

const ROOF_PATCHES: RoofPatchSpec[] = [
  { key: 'occluder-rg-roof', x: 362, y: 34, depth: 196 },
  { key: 'occluder-surau-roof', x: 86, y: 48, depth: 196 },
  { key: 'occluder-flagpole', x: 662, y: 353, depth: 472 },
  { key: 'occluder-cart', x: 355, y: 408, depth: 454 },
  { key: 'occluder-gapura', x: 808, y: 438, depth: 564 },
  { key: 'occluder-rangkiang', x: 920, y: 244, depth: 368 },
  { key: 'occluder-lapau', x: 734, y: 636, depth: 730 },
  { key: 'occluder-tree-plaza', x: 756.5, y: 334, depth: 432 },
  { key: 'occluder-bamboo-left', x: 750, y: 452, depth: 560 },
  { key: 'occluder-bamboo-right', x: 963, y: 455, depth: 562 },
  { key: 'occluder-coconut-well', x: 678, y: 628, depth: 726 },
];

const RIVER_WAYPOINTS: Point[] = [
  { x: 16, y: 566 },
  { x: 56, y: 572 },
  { x: 80, y: 616 },
  { x: 174, y: 618 },
  { x: 224, y: 632 },
  { x: 262, y: 682 },
  { x: 326, y: 702 },
  { x: 438, y: 706 },
  { x: 500, y: 726 },
  { x: 526, y: 760 },
  { x: 530, y: 848 },
  { x: 574, y: 902 },
  { x: 668, y: 912 },
  { x: 730, y: 912 },
  { x: 836, y: 910 },
  { x: 960, y: 908 },
];

const LANTERN_POINTS: Point[] = [
  // Surau
  { x: 132, y: 190 },
  { x: 194, y: 190 },
  // Rumah Gadang
  { x: 444, y: 186 },
  { x: 504, y: 184 },
  { x: 566, y: 186 },
  // Mid-left & Bottom-left houses
  { x: 138, y: 422 },
  { x: 134, y: 868 },
  // Top-right houses
  { x: 704, y: 122 },
  { x: 892, y: 124 },
  { x: 854, y: 264 },
  // Gapura
  { x: 822, y: 508 },
  { x: 922, y: 508 },
  // Lapau
  { x: 774, y: 716 },
  { x: 836, y: 716 },
];

const FIREFLY_ANCHORS: Point[] = [
  { x: 112, y: 270 },
  { x: 290, y: 215 },
  { x: 340, y: 345 },
  { x: 650, y: 310 },
  { x: 760, y: 365 },
  { x: 915, y: 420 },
  { x: 270, y: 510 },
  { x: 70, y: 690 },
  { x: 190, y: 675 },
  { x: 310, y: 695 },
  { x: 455, y: 710 },
  { x: 590, y: 865 },
  { x: 685, y: 880 },
  { x: 890, y: 860 },
  { x: 730, y: 605 },
  { x: 480, y: 430 },
  { x: 255, y: 840 },
  { x: 425, y: 920 },
];

export class OutdoorScene extends Phaser.Scene {
  private spawnPos: Point = { ...LANDMARKS.defaultSpawn };
  private player!: Phaser.Physics.Arcade.Sprite;
  private facing: 'down' | 'up' | 'left' | 'right' = 'down';
  private walls!: Phaser.Physics.Arcade.StaticGroup;

  private collisionGrid: number[][] = [];
  private losGrid: number[][] = [];
  private patrolWaypoints: Point[] = [];
  private hidingNodes: Point[] = [];

  private sawahSprite!: Phaser.GameObjects.Image;
  private kalengSprite!: Phaser.GameObjects.Image;
  private npcSipakSprite!: Phaser.GameObjects.Sprite;
  private npcSipakLabel: Phaser.GameObjects.Text | null = null;
  private npcVisuals: NpcVisual[] = [];
  private waterwheelSprite: Phaser.GameObjects.Sprite | null = null;
  private harvestGathering = false;
  private waterAmbientSound: Phaser.Sound.BaseSound | null = null;

  private atmosphere!: DayAtmosphereOverlay;

  // Ambient world FX pools
  private riverCumLens: number[] = [];
  private riverTotalLen = 0;
  private riverRipples: RiverRipple[] = [];
  private splashPuffs: SplashPuff[] = [];
  private lanternGlows: LanternGlow[] = [];
  private fireflies: Firefly[] = [];
  private lanternBaseAlpha = 0;
  private fireflyAlphaScale = 0;

  private interactables: InteractableDef[] = [];
  private nearestInteractable: InteractableDef | null = null;
  private promptBox!: Phaser.GameObjects.Container;
  private promptBg!: Phaser.GameObjects.Rectangle;
  private promptText!: Phaser.GameObjects.Text;

  // Kincir Air hold progress UI
  private kincirHoldMs = 0;
  private kincirBarContainer!: Phaser.GameObjects.Container;
  private kincirBarFill!: Phaser.GameObjects.Rectangle;
  private kincirWaterTick = 0;

  // Sipak Tekong Phase 2
  private sipak: SipakMatchState | null = null;
  private prologue: PrologueController | null = null;
  private sipakDebugOn = false;
  private debugGraphics!: Phaser.GameObjects.Graphics;

  // Lapis 1 Living NPC Greeting state
  private activeGreeting: ActiveGreetingBubble | null = null;
  private reactionBubbles: ReactionBubble[] = [];
  private nextGlobalGreetAllowedMs = 0;
  private lastGreetClickTime = -1;

  // Controls
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;
  private keyG!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;
  private keyF2!: Phaser.Input.Keyboard.Key;

  private lastPlayerX = LANDMARKS.defaultSpawn.x;
  private lastPlayerY = LANDMARKS.defaultSpawn.y;
  private transitioning = false;
  private audioStarted = false;
  private lateNightWarnedDay = -1;
  private midnightTriggered = false;
  private unsubscribeState: (() => void) | null = null;

  constructor() {
    super({ key: 'OutdoorScene' });
  }

  init(data?: OutdoorInitData): void {
    if (data && typeof data.spawnX === 'number' && typeof data.spawnY === 'number') {
      this.spawnPos = { x: data.spawnX, y: data.spawnY };
    } else {
      this.spawnPos = { ...LANDMARKS.defaultSpawn };
    }
  }

  create(): void {
    this.transitioning = false;
    this.midnightTriggered = false;
    this.interactables = [];
    this.nearestInteractable = null;
    this.kincirHoldMs = 0;
    this.sipak = null;
    this.waterwheelSprite = null;
    this.harvestGathering = false;
    this.npcSipakLabel = null;
    this.npcVisuals = [];
    this.activeGreeting = null;
    this.reactionBubbles = [];
    this.nextGlobalGreetAllowedMs = 0;
    this.lastGreetClickTime = -1;
    this.riverRipples = [];
    this.splashPuffs = [];
    this.lanternGlows = [];
    this.fireflies = [];

    gameState.setLocation('Nagari Minang');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.physics.world.setBounds(0, 0, WORLD_SIZE, WORLD_SIZE);
    this.add
      .image(0, 0, 'outdoor-map')
      .setOrigin(0, 0)
      .setDisplaySize(WORLD_SIZE, WORLD_SIZE)
      .setDepth(0);
    // The original PNG contains the static wheel. Use the existing clean map patch beneath its animated sprite.
    this.add.image(0, 0, 'outdoor-map-clean').setOrigin(0, 0).setCrop(80, 550, 94, 88).setDepth(1);

    this.loadMapGrids();
    this.buildStaticWalls();
    this.buildRoofOccluders();
    this.buildSawahAndProps();
    this.buildWorldAnimations();
    this.buildNpcsAndInteractables();
    this.buildPlayer();
    this.buildWorldUI();
    this.setupCameraAndTint();
    this.setupInput();
    this.registerEventBus();

    this.physics.add.collider(this.player, this.walls);

    this.unsubscribeState = gameState.onChange(() => {
      this.refreshSawahTexture();
      this.refreshTimeTint();
    });

    this.refreshSawahTexture();
    this.refreshTimeTint();

    if (shouldRunPrologue()) {
      let savedUdaPos: { x: number; y: number } | null = null;
      this.prologue = new PrologueController(
        this,
        this.player,
        (hidden) => {
          for (const npc of this.npcVisuals) {
            if (npc.npcId === 'datuak_rajo_mudo' || npc.npcId === 'anduang_ros') {
              npc.sprite.setVisible(!hidden);
              if (hidden) npc.label.setVisible(false);
            }
            if (npc.npcId === 'uda_hendra') {
              if (hidden) {
                savedUdaPos = { x: npc.x, y: npc.y };
                npc.x = 720;
                npc.y = 168;
                npc.sprite.setPosition(720, 168).setDepth(168);
                npc.ai.setPosition(720, 168);
                npc.label.setVisible(false);
                if (this.anims.exists('uda_hendra-idle-right')) {
                  npc.sprite.play('uda_hendra-idle-right', true);
                }
              } else if (savedUdaPos) {
                npc.x = savedUdaPos.x;
                npc.y = savedUdaPos.y;
                npc.sprite.setPosition(savedUdaPos.x, savedUdaPos.y).setDepth(savedUdaPos.y);
                npc.ai.setPosition(savedUdaPos.x, savedUdaPos.y);
                savedUdaPos = null;
              }
            }
          }
        },
        () => {
          this.prologue = null;
          this.facing = 'up';
          this.player.anims.play('rizal-idle-up', true);
          this.input.keyboard?.resetKeys();
        }
      );
      this.prologue.start();
    } else {
      this.cameras.main.fadeIn(300, 12, 10, 8);
    }

    this.events.on(Phaser.Scenes.Events.PAUSE, () => {
      if (this.waterAmbientSound && this.waterAmbientSound.isPlaying) {
        this.waterAmbientSound.pause();
      }
    });

    this.events.on(Phaser.Scenes.Events.RESUME, () => {
      this.input.keyboard?.resetKeys();
      gameState.setLocation('Nagari Minang');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }
      this.refreshSawahTexture();
      this.refreshTimeTint();
    });

    this.events.on(Phaser.Scenes.Events.PAUSE, () => {
      audioEngine.setFootsteps(false);
    });

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audioEngine.setFootsteps(false);
      this.clearActiveGreetingWithoutPenalty();
      this.clearAllReactionBubbles();
      this.cleanupSipakMatch(false);
      this.prologue?.destroy();
      this.prologue = null;
      if (this.waterAmbientSound) {
        this.waterAmbientSound.stop();
        this.waterAmbientSound.destroy();
        this.waterAmbientSound = null;
      }
      this.cleanupEventBus();
      if (this.unsubscribeState) {
        this.unsubscribeState();
        this.unsubscribeState = null;
      }
    });
  }

  private loadMapGrids(): void {
    const mapJson = this.cache.json.get('outdoor-collision') as TiledCollisionMap | undefined;
    if (!mapJson) return;
    this.collisionGrid = extractGrid(mapJson, 'collision');
    this.losGrid = extractGrid(mapJson, 'los_occluder');
    this.patrolWaypoints = extractWaypoints(mapJson, 'waypoint');
    this.hidingNodes = extractWaypoints(mapJson, 'hiding');
  }

  private buildStaticWalls(): void {
    this.walls = this.physics.add.staticGroup();
    const rows = this.collisionGrid.length;
    const cols = this.collisionGrid[0]?.length ?? 0;

    // Merge contiguous blocked horizontal tile runs for lean static bodies
    for (let ty = 0; ty < rows; ty++) {
      let runStart = -1;
      for (let tx = 0; tx <= cols; tx++) {
        const blocked = tx < cols && this.collisionGrid[ty][tx] === 1;
        if (blocked && runStart === -1) {
          runStart = tx;
        } else if (!blocked && runStart !== -1) {
          const runLen = tx - runStart;
          const x = runStart * TILE_SIZE;
          const y = ty * TILE_SIZE;
          const w = runLen * TILE_SIZE;
          const h = TILE_SIZE;
          const rect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
          this.physics.add.existing(rect, true);
          this.walls.add(rect);
          runStart = -1;
        }
      }
    }
  }

  private buildRoofOccluders(): void {
    for (const spec of ROOF_PATCHES) {
      if (this.textures.exists(spec.key)) {
        this.add
          .image(spec.x, spec.y, spec.key)
          .setOrigin(0, 0)
          .setDepth(spec.depth);
      }
    }
  }

  private buildSawahAndProps(): void {
    const sr = LANDMARKS.sawahRect;
    this.sawahSprite = this.add
      .image(sr.x, sr.y, 'sawah-IDLE')
      .setOrigin(0, 0)
      .setDisplaySize(sr.w, sr.h)
      .setDepth(5);

    this.kalengSprite = this.add
      .image(LANDMARKS.sipakTekongCenter.x, LANDMARKS.sipakTekongCenter.y, 'kaleng-stack')
      .setOrigin(0.5, 1)
      .setDepth(LANDMARKS.sipakTekongCenter.y);
  }

  private buildWorldAnimations(): void {
    // 1. Bendera Merah Putih (plaza flagpole)
    if (this.textures.exists('flag-indo') && this.anims.exists('anim-flag-indo')) {
      this.add
        .sprite(671, 359, 'flag-indo')
        .setOrigin(0, 0)
        .setDepth(474)
        .play('anim-flag-indo');
    }

    // 2. Bendera Marawa Left & Right (Gapura)
    if (this.textures.exists('marawa-left') && this.anims.exists('anim-marawa-left')) {
      this.add
        .sprite(801, 557, 'marawa-left')
        .setOrigin(0.5, 1)
        .setDepth(566)
        .play('anim-marawa-left');
    }
    if (this.textures.exists('marawa-right') && this.anims.exists('anim-marawa-right')) {
      this.add
        .sprite(946, 557, 'marawa-right')
        .setOrigin(0.5, 1)
        .setDepth(566)
        .play({ key: 'anim-marawa-right', startFrame: 3 });
    }

    // 3. Kincir Air (rotating wooden waterwheel + foam)
    if (this.textures.exists('waterwheel') && this.anims.exists('anim-waterwheel')) {
      this.waterwheelSprite = this.add
        .sprite(121, 599, 'waterwheel')
        .setOrigin(0.5, 0.5)
        .setDepth(634)
        .play('anim-waterwheel');
    }

    // 4. Waterfall cascade at sawah inlet

    // 5. River polyline cumulative lengths & flowing ripples
    this.riverCumLens = [0];
    let total = 0;
    for (let i = 1; i < RIVER_WAYPOINTS.length; i++) {
      const a = RIVER_WAYPOINTS[i - 1];
      const b = RIVER_WAYPOINTS[i];
      total += Math.hypot(b.x - a.x, b.y - a.y);
      this.riverCumLens.push(total);
    }
    this.riverTotalLen = total;

    if (this.textures.exists('fx-ripple') && this.riverTotalLen > 0) {
      const rippleCount = 18;
      for (let i = 0; i < rippleCount; i++) {
        const sprite = this.add
          .image(0, 0, 'fx-ripple')
          .setOrigin(0.5, 0.5)
          .setDepth(6)
          .setAlpha(0.7);
        this.riverRipples.push({
          sprite,
          dist: (i / rippleCount) * this.riverTotalLen,
          speed: 24 + (i % 3) * 5,
          phase: i * 1.1,
          lateralOffset: ((i % 3) - 1) * 4,
        });
      }
    }

    // 6. Waterfall & waterwheel splash foam puffs
    if (this.textures.exists('fx-splash')) {
      const splashSources: Array<{ x: number; y: number; depth: number; spreadX: number }> = [
        { x: 38, y: 654, depth: 13, spreadX: 16 },
        { x: 44, y: 658, depth: 13, spreadX: 14 },
        { x: 32, y: 656, depth: 13, spreadX: 12 },
        { x: 112, y: 632, depth: 635, spreadX: 20 },
        { x: 130, y: 634, depth: 635, spreadX: 20 },
        { x: 121, y: 636, depth: 635, spreadX: 16 },
      ];
      splashSources.forEach((src, idx) => {
        const sprite = this.add
          .image(src.x, src.y, 'fx-splash')
          .setOrigin(0.5, 0.5)
          .setDepth(src.depth)
          .setAlpha(0);
        const lifeMs = 650 + (idx % 3) * 180;
        this.splashPuffs.push({
          sprite,
          originX: src.x + (((idx % 3) - 1) * src.spreadX) * 0.5,
          originY: src.y,
          vx: ((idx % 2 === 0 ? 1 : -1) * (8 + (idx % 3) * 4)),
          vy: -(10 + (idx % 3) * 4),
          ageMs: (idx / splashSources.length) * lifeMs,
          lifeMs,
        });
      });
    }

    // 7. Warm porch / lantern glow halos (visible in SORE & MALAM above ambientTint)
    if (this.textures.exists('fx-lantern-glow')) {
      LANTERN_POINTS.forEach((pt, idx) => {
        const sprite = this.add
          .image(pt.x, pt.y, 'fx-lantern-glow')
          .setOrigin(0.5, 0.5)
          .setDepth(9050)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setVisible(false)
          .setAlpha(0);
        this.lanternGlows.push({
          sprite,
          phase: idx * 1.37,
          baseScale: 0.95 + (idx % 3) * 0.14,
        });
      });
    }

    // 8. Evening/night ambient fireflies
    if (this.textures.exists('fx-firefly')) {
      FIREFLY_ANCHORS.forEach((pt, idx) => {
        const sprite = this.add
          .image(pt.x, pt.y, 'fx-firefly')
          .setOrigin(0.5, 0.5)
          .setDepth(9060)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setVisible(false)
          .setAlpha(0);
        this.fireflies.push({
          sprite,
          homeX: pt.x,
          homeY: pt.y,
          radiusX: 16 + (idx % 4) * 8,
          radiusY: 12 + (idx % 3) * 7,
          speedX: 0.0007 + (idx % 5) * 0.00018,
          speedY: 0.0009 + (idx % 4) * 0.00021,
          phase: idx * 1.9,
          blinkSpeed: 0.0022 + (idx % 3) * 0.0008,
        });
      });
    }
  }

  private sampleRiverPoint(dist: number): { x: number; y: number; angle: number } {
    const wrapped = ((dist % this.riverTotalLen) + this.riverTotalLen) % this.riverTotalLen;
    for (let i = 1; i < this.riverCumLens.length; i++) {
      if (wrapped <= this.riverCumLens[i] || i === this.riverCumLens.length - 1) {
        const segStart = this.riverCumLens[i - 1];
        const segLen = Math.max(0.001, this.riverCumLens[i] - segStart);
        const t = Phaser.Math.Clamp((wrapped - segStart) / segLen, 0, 1);
        const a = RIVER_WAYPOINTS[i - 1];
        const b = RIVER_WAYPOINTS[i];
        return {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
        };
      }
    }
    const p0 = RIVER_WAYPOINTS[0];
    return { x: p0.x, y: p0.y, angle: 0 };
  }

  private isUnderRiverBridge(x: number, y: number): boolean {
    // Bridge 1 (x:360..414, y:676..738)
    if (x >= 352 && x <= 422 && y >= 672 && y <= 742) return true;
    // Bridge 2 (x:506..568, y:774..832)
    if (x >= 498 && x <= 576 && y >= 768 && y <= 838) return true;
    // Bridge 3 (x:750..806, y:882..940)
    if (x >= 742 && x <= 814 && y >= 876 && y <= 946) return true;
    return false;
  }

  private getDistanceToWater(px: number, py: number): number {
    let minDist = Infinity;

    // 1. River polyline segments
    for (let i = 1; i < RIVER_WAYPOINTS.length; i++) {
      const a = RIVER_WAYPOINTS[i - 1];
      const b = RIVER_WAYPOINTS[i];
      const abx = b.x - a.x;
      const aby = b.y - a.y;
      const lenSq = abx * abx + aby * aby;
      const t = lenSq > 0 ? Phaser.Math.Clamp(((px - a.x) * abx + (py - a.y) * aby) / lenSq, 0, 1) : 0;
      const cx = a.x + t * abx;
      const cy = a.y + t * aby;
      const d = Math.hypot(px - cx, py - cy);
      if (d < minDist) minDist = d;
    }

    // 2. Waterwheel, Waterfall, and Stone Well near Lapau
    const extraWaterPoints: readonly Point[] = [
      { x: 121, y: 599 }, // kincir air
      { x: 44, y: 638 }, // air terjun sawah
      { x: 685, y: 720 }, // sumur batu dekat Lapau
    ];
    for (const wp of extraWaterPoints) {
      const d = Math.hypot(px - wp.x, py - wp.y);
      if (d < minDist) minDist = d;
    }

    return minDist;
  }

  private updateWaterAmbient(): void {
    if (!this.cache.audio.exists('ambient-water')) return;

    const muted = audioEngine.isMuted() || Boolean(this.prologue?.isActive);
    const maxDist = 200;
    const fullVolDist = 36;
    const maxVol = 0.55;

    const d = this.player ? this.getDistanceToWater(this.player.x, this.player.y) : Infinity;
    const ratio = muted
      ? 0
      : Phaser.Math.Clamp((maxDist - d) / (maxDist - fullVolDist), 0, 1);
    const targetVol = ratio * maxVol;

    if (!this.waterAmbientSound) {
      if (targetVol <= 0.01 || !this.audioStarted) return;
      this.waterAmbientSound = this.sound.add('ambient-water', { loop: true, volume: targetVol });
      this.waterAmbientSound.play();
      return;
    }

    const snd = this.waterAmbientSound as Phaser.Sound.WebAudioSound | Phaser.Sound.HTML5AudioSound;
    if (targetVol <= 0.01) {
      if (snd.isPlaying) snd.pause();
      if (typeof snd.setVolume === 'function') snd.setVolume(0);
    } else {
      if (typeof snd.setVolume === 'function') snd.setVolume(targetVol);
      if (snd.isPaused) snd.resume();
      else if (!snd.isPlaying && this.audioStarted) snd.play();
    }
  }

  private updateAmbientEffects(time: number, delta: number): void {
    this.updateWaterAmbient();
    const dtSec = delta / 1000;

    // River ripples scrolling downstream
    for (const r of this.riverRipples) {
      r.dist = (r.dist + r.speed * dtSec) % this.riverTotalLen;
      const sample = this.sampleRiverPoint(r.dist);
      const perpAngle = sample.angle + Math.PI / 2;
      const rx = sample.x + Math.cos(perpAngle) * r.lateralOffset;
      const ry = sample.y + Math.sin(perpAngle) * r.lateralOffset;

      if (this.isUnderRiverBridge(rx, ry)) {
        r.sprite.setVisible(false);
      } else {
        r.sprite.setVisible(true);
        r.sprite.setPosition(rx, ry);
        r.sprite.setRotation(sample.angle);
        const shimmer = 0.55 + 0.35 * Math.sin(time * 0.0045 + r.phase);
        r.sprite.setAlpha(shimmer);
        r.sprite.setScale(0.85 + 0.2 * Math.sin(time * 0.003 + r.phase));
      }
    }

    // Waterfall & waterwheel foam splashes
    for (const puff of this.splashPuffs) {
      puff.ageMs += delta;
      if (puff.ageMs >= puff.lifeMs) {
        puff.ageMs %= puff.lifeMs;
      }
      const p = puff.ageMs / puff.lifeMs;
      const px = puff.originX + puff.vx * p;
      const py = puff.originY + puff.vy * p + 12 * p * p;
      puff.sprite.setPosition(px, py);
      puff.sprite.setAlpha(Math.sin(p * Math.PI) * 0.8);
      puff.sprite.setScale(0.65 + p * 0.45);
    }

    // Lantern glow flicker (SORE & MALAM)
    if (this.lanternBaseAlpha > 0) {
      for (const l of this.lanternGlows) {
        const flicker = Math.sin(time * 0.006 + l.phase) * 0.06 + Math.sin(time * 0.014 + l.phase * 2) * 0.03;
        l.sprite.setVisible(true);
        l.sprite.setAlpha(Phaser.Math.Clamp(this.lanternBaseAlpha + flicker, 0.05, 0.95));
        l.sprite.setScale(l.baseScale + flicker * 0.35);
      }
    }

    // Drifting fireflies (SORE & MALAM)
    if (this.fireflyAlphaScale > 0) {
      for (const ff of this.fireflies) {
        const fx = ff.homeX + Math.sin(time * ff.speedX + ff.phase) * ff.radiusX;
        const fy = ff.homeY + Math.cos(time * ff.speedY + ff.phase * 1.3) * ff.radiusY;
        const blink = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(time * ff.blinkSpeed + ff.phase));
        ff.sprite.setVisible(true);
        ff.sprite.setPosition(fx, fy);
        ff.sprite.setAlpha(blink * this.fireflyAlphaScale);
      }
    }
  }

  private ensureNpcAnimations(npcId: NpcId): void {
    if (!this.textures.exists(npcId)) return;
    const walkDirs: Array<{ name: FacingDirection; row: number }> = [
      { name: 'down', row: 0 },
      { name: 'up', row: 1 },
      { name: 'left', row: 2 },
      { name: 'right', row: 3 },
    ];

    for (const { name, row } of walkDirs) {
      const start = row * 6;
      const end = start + 5;
      const walkKey = `${npcId}-walk-${name}`;
      if (!this.anims.exists(walkKey)) {
        this.anims.create({
          key: walkKey,
          frames: this.anims.generateFrameNumbers(npcId, { start, end }),
          frameRate: 9,
          repeat: -1,
        });
      }

      if (name !== 'down') {
        const idleDirKey = `${npcId}-idle-${name}`;
        if (!this.anims.exists(idleDirKey)) {
          this.anims.create({
            key: idleDirKey,
            frames: [{ key: npcId, frame: start }],
            frameRate: 1,
            repeat: 0,
          });
        }
      }
    }

    for (const idleKey of [`${npcId}-idle`, `${npcId}-idle-down`]) {
      if (!this.anims.exists(idleKey)) {
        this.anims.create({
          key: idleKey,
          frames: this.anims.generateFrameNumbers(npcId, { start: 24, end: 29 }),
          frameRate: 5,
          repeat: -1,
        });
      }
    }
  }

  private createNpcSprite(
    interactableId: string,
    x: number,
    y: number,
    npcId: NpcId,
    tag: string
  ): NpcVisual {
    this.ensureNpcAnimations(npcId);

    const sprite = this.add
      .sprite(x, y, npcId, 24)
      .setOrigin(0.5, 1)
      .setDepth(y)
      .setInteractive({ useHandCursor: true });
    if (this.anims.exists(`${npcId}-idle-down`)) {
      sprite.anims.play(`${npcId}-idle-down`, true);
    } else if (this.anims.exists(`${npcId}-idle`)) {
      sprite.anims.play(`${npcId}-idle`, true);
    }

    const label = this.add
      .text(Math.round(x), Math.round(y - 46), tag, {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#fff6da',
        stroke: '#1e110a',
        strokeThickness: 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(7400)
      .setVisible(false);

    const fallbackZone = OUTDOOR_ACTIVITY_ZONES.lapangan;
    const schedule = OUTDOOR_NPC_SCHEDULES[npcId] ?? {
      PAGI: fallbackZone,
      SIANG: fallbackZone,
      SORE: fallbackZone,
      MALAM: fallbackZone,
    };

    const ai = new NpcWanderAI({
      npcId,
      startPos: { x, y },
      collisionGrid: this.collisionGrid,
      tileSize: TILE_SIZE,
      walkSpeed: OUTDOOR_NPC_SPEEDS[npcId] ?? 42,
      schedule,
    });

    const visual: NpcVisual = {
      npcId,
      interactableId,
      displayName: tag,
      sprite,
      label,
      ai,
      x,
      y,
      lastApproachRollMs: -GREET_APPROACH_COOLDOWN_MS,
      wasInGreetRange: false,
      lastGreetingText: null,
      lastGreetingAtMs: -GREET_CONTINUITY_WINDOW_MS,
    };

    sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown() || this.isInputBlocked() || this.sipak?.active) {
        return;
      }
      if (this.activeGreeting && this.activeGreeting.npc.npcId === npcId) {
        this.ensureAudioStarted();
        this.lastGreetClickTime = pointer.downTime;
        pointer.event?.stopPropagation();
        this.resolveActiveGreeting('REPLIED');
      }
    });

    this.npcVisuals.push(visual);
    return visual;
  }

  private buildNpcsAndInteractables(): void {
    // NPC visuals bound cleanly to their interactable IDs
    this.createNpcSprite('npc_tari', LANDMARKS.npcTari.x, LANDMARKS.npcTari.y, 'uni_rahmi', 'Uni Rahmi');
    const sipakNpc = this.createNpcSprite(
      'npc_sipak',
      LANDMARKS.npcSipak.x,
      LANDMARKS.npcSipak.y,
      'diki',
      'Diki'
    );
    this.npcSipakSprite = sipakNpc.sprite;
    this.npcSipakLabel = sipakNpc.label;
    this.createNpcSprite('npc_pacu', LANDMARKS.npcPacu.x, LANDMARKS.npcPacu.y, 'mak_darman', 'Mak Darman');
    this.createNpcSprite('npc_landik', LANDMARKS.npcLandik.x, LANDMARKS.npcLandik.y, 'rehan', 'Rehan');
    this.createNpcSprite('npc_silek', LANDMARKS.npcSilek.x, LANDMARKS.npcSilek.y, 'mak_sati', 'Mak Sati');
    this.createNpcSprite('npc_intan', LANDMARKS.npcIntan.x, LANDMARKS.npcIntan.y, 'intan', 'Intan');
    this.createNpcSprite('npc_uda_hendra', LANDMARKS.npcUdaHendra.x, LANDMARKS.npcUdaHendra.y, 'uda_hendra', 'Uda Hendra');
    this.createNpcSprite('npc_niniak_nur', LANDMARKS.npcNiniakNur.x, LANDMARKS.npcNiniakNur.y, 'niniak_nur', 'Niniak Nur');
    this.createNpcSprite('npc_nadya', LANDMARKS.npcNadya.x, LANDMARKS.npcNadya.y, 'nadya', 'Nadya');
    // Remaining 8 NPCs (visible outdoors whenever their schedule places them in 'outdoor')
    this.createNpcSprite('npc_tek_yanti', LANDMARKS.lapauInteract.x - 24, LANDMARKS.lapauInteract.y, 'tek_yanti', 'Tek Yanti');
    this.createNpcSprite('npc_datuak', LANDMARKS.rumahGadangReturn.x - 36, LANDMARKS.rumahGadangReturn.y + 18, 'datuak_rajo_mudo', 'Datuak');
    this.createNpcSprite('npc_anduang', LANDMARKS.rumahGadangReturn.x + 28, LANDMARKS.rumahGadangReturn.y + 20, 'anduang_ros', 'Anduang Ros');
    this.createNpcSprite('npc_aulia', LANDMARKS.npcNiniakNur.x - 24, LANDMARKS.npcNiniakNur.y + 12, 'aulia', 'Aulia');
    this.createNpcSprite('npc_farel', LANDMARKS.surauReturn.x + 28, LANDMARKS.surauReturn.y + 16, 'farel', 'Farel');
    this.createNpcSprite('npc_bagas', LANDMARKS.surauReturn.x - 26, LANDMARKS.surauReturn.y + 22, 'bagas', 'Bagas');
    this.createNpcSprite('npc_nisa', LANDMARKS.npcTari.x + 28, LANDMARKS.npcTari.y + 14, 'nisa', 'Nisa');
    this.createNpcSprite('npc_uni_fitri', LANDMARKS.lapauInteract.x - 56, LANDMARKS.lapauInteract.y - 6, 'uni_fitri', 'Uni Fitri');

    const hairClip = this.add.rectangle(626, 468, 8, 4, 0xf3c18b).setStrokeStyle(1, 0x4e3220).setDepth(468).setVisible(false);
    this.interactables.push({
      id: 'quest_intan_clip', x: 626, y: 468, radius: 28, disabledDuringSipak: true,
      getLabel: () => 'Ambil jepit rambut',
      onInteract: () => {
        if (!questState.markSideQuestReady('sq_intan_barang')) return;
        hairClip.setVisible(false);
        this.game.events.emit('ui:toast', 'Jepit rambut ketemu. Kembalikan ke Intan.', '#86efac');
      },
    });
    this.interactables.push({
      id: 'alek_nagari', x: LANDMARKS.defaultSpawn.x, y: LANDMARKS.defaultSpawn.y, radius: 44,
      disabledDuringSipak: true, getLabel: () => 'Hadiri Alek Nagari',
      onInteract: () => this.game.events.emit('ui:dialog', {
        speaker: 'Alek Nagari', text: 'Warga berkumpul di halaman Rumah Gadang.',
        lines: [
          { speaker: 'Datuak Rajo Mudo', text: 'Alek Nagari kita mulai. Terima kasih untuk semua yang sudah bekerja, dari sawah sampai halaman ini.' },
          { speaker: 'Rizal', text: 'Dulu aku cuma ingin cepat pulang. Sekarang aku tahu kenapa semua orang mau repot menyiapkannya.' },
          { speaker: 'Anduang Ros', text: 'Lihatlah warga mulai menari. Duduk dulu, Ijal. Hari ini waktunya menikmati hasil kerja bersama.' },
        ],
        confirmLabel: 'Selesai Hadir', onConfirm: () => {
          const done = questState.evaluateMainQuestTriggers({ day: gameState.day, storyEvent: 'alek' });
          if (!done) return;
          applyMainQuestRewards(done);
          this.game.events.emit('ui:toast', 'Alek Nagari selesai. Temui Datuak besok.', '#86efac');
        },
      }),
    });
    const syncClip = () => {
      hairClip.setVisible(questState.getSideQuestStatus('sq_intan_barang') === 'ACTIVE');
    };
    syncClip();
    const unsubscribe = questState.onChange(syncClip);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);

    // 1. Portal: Rumah Gadang
    this.interactables.push({
      id: 'portal_rumah_gadang',
      x: LANDMARKS.rumahGadangDoor.x,
      y: LANDMARKS.rumahGadangDoor.y,
      radius: 38,
      disabledDuringSipak: true,
      getLabel: () => 'Masuk Rumah Gadang',
      onInteract: () => this.enterInterior('RumahGadangScene'),
    });

    // 2. Portal: Surau
    this.interactables.push({
      id: 'portal_surau',
      x: LANDMARKS.surauDoor.x,
      y: LANDMARKS.surauDoor.y,
      radius: 38,
      disabledDuringSipak: true,
      getLabel: () => 'Masuk Surau',
      onInteract: () => this.enterInterior('SurauScene'),
    });

    // 3. Petak Sawah (Nanam Padi)
    this.interactables.push({
      id: 'sawah',
      x: LANDMARKS.sawahInteract.x,
      y: LANDMARKS.sawahInteract.y,
      radius: 56,
      disabledDuringSipak: true,
      getLabel: () => {
        switch (gameState.paddyState) {
          case 'IDLE':
            return 'Sawah: Cangkul [Slot 1]';
          case 'PLOWED':
            return 'Sawah: Tanam Bibit [Slot 2]';
          case 'PLANTED':
            return 'Sawah: Perlu Air (Kincir Air)';
          case 'WATERED':
            return 'Sawah Terairi';
          case 'GROWING':
            return `Padi Tumbuh Hr ${gameState.paddyGrowthDay}/3`;
          case 'READY_TO_HARVEST':
            return 'Panen Padi: Sabit [Slot 3]';
        }
      },
      onInteract: () => this.interactSawah(),
    });

    // 4. Kincir Air (Hold E/Space/Click 1.5s when PLANTED)
    this.interactables.push({
      id: 'kincir_air',
      x: LANDMARKS.kincirAirInteract.x,
      y: LANDMARKS.kincirAirInteract.y,
      radius: 48,
      disabledDuringSipak: true,
      getLabel: () =>
        gameState.paddyState === 'PLANTED'
          ? 'Tahan [E] Buka Kincir Air'
          : 'Kincir Air Sawah',
      onInteract: () => {
        if (gameState.paddyState !== 'PLANTED') {
          const msg =
            gameState.paddyState === 'IDLE' || gameState.paddyState === 'PLOWED'
              ? 'Cangkul & tanam bibit di sawah dulu sebelum membuka Kincir Air!'
              : 'Sawah sudah dialiri air!';
          this.game.events.emit('ui:toast', msg, '#ffcc80');
        }
      },
    });

    // 5. Rangkiang (Setor Gabah)
    this.interactables.push({
      id: 'rangkiang',
      x: LANDMARKS.rangkiangInteract.x,
      y: LANDMARKS.rangkiangInteract.y,
      radius: 50,
      disabledDuringSipak: true,
      getLabel: () =>
        gameState.inventory.gabah > 0
          ? 'Setor Gabah ke Rangkiang (+Rp 2.500)'
          : 'Rangkiang (Lumbung Padi)',
      onInteract: () => this.interactRangkiang(),
    });

    // 6. Portal: Lapau Tek Yanti
    this.interactables.push({
      id: 'portal_lapau',
      x: LANDMARKS.lapauDoor.x,
      y: LANDMARKS.lapauDoor.y,
      radius: 38,
      disabledDuringSipak: true,
      getLabel: () => 'Masuk Lapau Tek Yanti',
      onInteract: () => this.enterInterior('LapauScene'),
    });

    // 7. Sipak Tekong (Center plaza cans + NPC)
    this.interactables.push({
      id: 'npc_sipak',
      x: (LANDMARKS.sipakTekongCenter.x + LANDMARKS.npcSipak.x) / 2,
      y: LANDMARKS.sipakTekongCenter.y,
      radius: 56,
      disabledDuringSipak: true,
      getLabel: () => 'Main Sipak Tekong',
      onInteract: () =>
        this.tryLaunchActivity(
          'sipak_tekong',
          'SipakTekongThrowScene',
          'Diki',
          'diki',
          'happy',
          'Ayo main Sipak Tekong! Lempar sendal ke tumpukan kaleng—yang berhasil merobohkan duluan jadi Pengumpet!',
          'Main!',
          DIALOGUES.npc_sipak.lines
        ),
    });

    // 8. Tari Gelombang
    this.interactables.push({
      id: 'npc_tari',
      x: LANDMARKS.npcTari.x,
      y: LANDMARKS.npcTari.y,
      radius: 46,
      disabledDuringSipak: true,
      getLabel: () => 'Latihan Tari Gelombang',
      onInteract: () =>
        this.tryLaunchActivity(
          'tari_gelombang',
          'TariGelombangScene',
          'Uni Rahmi',
          'uni_rahmi',
          'teaching',
          'Siap tampil di halaman Rumah Gadang? Ikuti irama Talempong & Gandang dengan tombol panah / W A S D!',
          'Menari!',
          DIALOGUES.npc_tari.lines
        ),
    });

    // 9. Pacu Kabau
    this.interactables.push({
      id: 'npc_pacu',
      x: LANDMARKS.npcPacu.x,
      y: LANDMARKS.npcPacu.y,
      radius: 46,
      disabledDuringSipak: true,
      getLabel: () => 'Lomba Pacu Kabau',
      onInteract: () =>
        this.tryLaunchActivity(
          'pacu_kabau',
          'PacuKabauScene',
          'Mak Darman',
          'mak_darman',
          'happy',
          'Ayo pacu sepasang kerbaumu di lintasan lumpur sawah! Spam Klik Kiri atau [Spasi] secepat mungkin!',
          'Balap!',
          DIALOGUES.npc_pacu.lines
        ),
    });

    // 10. Malandik (Layang-Layang)
    this.interactables.push({
      id: 'npc_landik',
      x: LANDMARKS.npcLandik.x,
      y: LANDMARKS.npcLandik.y,
      radius: 46,
      disabledDuringSipak: true,
      getLabel: () => 'Lomba Layangan (Malandik)',
      onInteract: () =>
        this.tryLaunchActivity(
          'landik',
          'LandikScene',
          'Rehan',
          'rehan',
          'happy',
          'Angin sore pas. Klik tepat waktu, lalu ikuti jalur lenggok layangan dengan mouse.',
          'Adu Layangan!',
          DIALOGUES.npc_landik.lines
        ),
    });

    // 11. Latihan Silek
    this.interactables.push({
      id: 'npc_silek',
      x: LANDMARKS.npcSilek.x,
      y: LANDMARKS.npcSilek.y,
      radius: 46,
      disabledDuringSipak: true,
      getLabel: () => 'Latihan Silek Minang',
      onInteract: () =>
        this.tryLaunchActivity(
          'silek',
          'SilekScene',
          'Mak Sati',
          'mak_sati',
          'neutral',
          'Perhatikan jurus kuda-kuda dan tangkisanku di halaman Surau, lalu ulangi urutannya selama 3 ronde!',
          'Berlatih!',
          DIALOGUES.npc_silek.lines
        ),
    });

    // 12. Warga Nagari — Intan
    this.interactables.push({
      id: 'npc_intan',
      x: LANDMARKS.npcIntan.x,
      y: LANDMARKS.npcIntan.y,
      radius: 44,
      disabledDuringSipak: true,
      getLabel: () => 'Bicara dengan Intan',
      onInteract: () =>
        this.openOutdoorNpcDialog(
          'intan',
          'Intan',
          'happy',
          DIALOGUES.npc_intan?.lines,
          DIALOGUES.npc_intan?.lines[0]?.text ?? 'Halo, Rizal!'
        ),
    });

    // 13. Warga Nagari — Uda Hendra
    this.interactables.push({
      id: 'npc_uda_hendra',
      x: LANDMARKS.npcUdaHendra.x,
      y: LANDMARKS.npcUdaHendra.y,
      radius: 44,
      disabledDuringSipak: true,
      getLabel: () => 'Bicara dengan Uda Hendra',
      onInteract: () =>
        this.openOutdoorNpcDialog(
          'uda_hendra',
          'Uda Hendra',
          'happy',
          DIALOGUES.npc_uda_hendra?.lines,
          DIALOGUES.npc_uda_hendra?.lines[0]?.text ?? 'Halo, Rizal!'
        ),
    });

    // 14. Warga Nagari — Niniak Nur
    this.interactables.push({
      id: 'npc_niniak_nur',
      x: LANDMARKS.npcNiniakNur.x,
      y: LANDMARKS.npcNiniakNur.y,
      radius: 44,
      disabledDuringSipak: true,
      getLabel: () => 'Bicara dengan Niniak Nur',
      onInteract: () =>
        this.openOutdoorNpcDialog(
          'niniak_nur',
          'Niniak Nur',
          'happy',
          DIALOGUES.npc_niniak_nur?.lines,
          DIALOGUES.npc_niniak_nur?.lines[0]?.text ?? 'Halo, Rizal!'
        ),
    });

    // 15. Warga Nagari — Nadya
    this.interactables.push({
      id: 'npc_nadya',
      x: LANDMARKS.npcNadya.x,
      y: LANDMARKS.npcNadya.y,
      radius: 44,
      disabledDuringSipak: true,
      getLabel: () => 'Bicara dengan Nadya',
      onInteract: () =>
        this.openOutdoorNpcDialog(
          'nadya',
          'Nadya',
          'happy',
          DIALOGUES.npc_nadya?.lines,
          DIALOGUES.npc_nadya?.lines[0]?.text ?? 'Halo, Rizal!'
        ),
    });

    // 16. Tek Yanti (outside Lapau — food purchase remains available outdoors!)
    this.interactables.push({
      id: 'npc_tek_yanti',
      x: LANDMARKS.lapauInteract.x - 24,
      y: LANDMARKS.lapauInteract.y,
      radius: 46,
      disabledDuringSipak: true,
      getLabel: () => 'Tek Yanti — Beli Nasi Kapau (Rp 500)',
      onInteract: () => {
        audioEngine.sfxInteract();
        const lapauLines = DIALOGUES.lapau?.lines ?? [];
        this.game.events.emit('ui:dialog', {
          speaker: 'Tek Yanti',
          npcId: 'tek_yanti',
          npcExpression: 'happy',
          text: 'Singgah dulu, Zal! Nasi Kapau hangat (+35 Stamina) cuma Rp 500.',
          lines: lapauLines.length > 0 ? lapauLines : undefined,
          confirmLabel: 'Beli Rp 500',
          onConfirm: () => {
            if (gameState.spendMoney(500)) {
              gameState.addMakanan(1);
              audioEngine.sfxCoin();
              this.game.events.emit('ui:toast', 'Membeli 1 Makanan Lapau (+35 Stamina). Tekan [5] lalu [E]!', '#a5d6a7');
            } else {
              this.game.events.emit('ui:toast', 'Uang tidak cukup (butuh Rp 500)!', '#ef9a9a');
            }
          },
        });
      },
    });

    const extraOutdoorNpcs: Array<{ id: string; npcId: NpcId; name: string; key: string; x: number; y: number }> = [
      { id: 'npc_datuak', npcId: 'datuak_rajo_mudo', name: 'Datuak Rajo Mudo', key: 'npc_datuak', x: LANDMARKS.rumahGadangReturn.x - 36, y: LANDMARKS.rumahGadangReturn.y + 18 },
      { id: 'npc_anduang', npcId: 'anduang_ros', name: 'Anduang Ros', key: 'npc_anduang', x: LANDMARKS.rumahGadangReturn.x + 28, y: LANDMARKS.rumahGadangReturn.y + 20 },
      { id: 'npc_aulia', npcId: 'aulia', name: 'Aulia', key: 'npc_aulia', x: LANDMARKS.npcNiniakNur.x - 24, y: LANDMARKS.npcNiniakNur.y + 12 },
      { id: 'npc_farel', npcId: 'farel', name: 'Farel', key: 'npc_farel', x: LANDMARKS.surauReturn.x + 28, y: LANDMARKS.surauReturn.y + 16 },
      { id: 'npc_bagas', npcId: 'bagas', name: 'Bagas', key: 'npc_bagas', x: LANDMARKS.surauReturn.x - 26, y: LANDMARKS.surauReturn.y + 22 },
      { id: 'npc_nisa', npcId: 'nisa', name: 'Nisa', key: 'npc_nisa', x: LANDMARKS.npcTari.x + 28, y: LANDMARKS.npcTari.y + 14 },
      { id: 'npc_uni_fitri', npcId: 'uni_fitri', name: 'Uni Fitri', key: 'npc_uni_fitri', x: LANDMARKS.lapauInteract.x - 56, y: LANDMARKS.lapauInteract.y - 6 },
    ];
    for (const spec of extraOutdoorNpcs) {
      this.interactables.push({
        id: spec.id,
        x: spec.x,
        y: spec.y,
        radius: 44,
        disabledDuringSipak: true,
        getLabel: () => `Bicara dengan ${spec.name}`,
        onInteract: () =>
          this.openOutdoorNpcDialog(
            spec.npcId,
            spec.name,
            'neutral',
            DIALOGUES[spec.key]?.lines,
            DIALOGUES[spec.key]?.lines[0]?.text ?? `Halo, Rizal!`
          ),
      });
    }
  }

  private openOutdoorNpcDialog(
    npcId: NpcId,
    speaker: string,
    npcExpression: string,
    baseLines: DialogLine[] | undefined,
    fallbackText: string
  ): void {
    audioEngine.sfxInteract();
    const greetText = this.consumeGreetingContinuity(npcId);
    const lines: DialogLine[] | undefined = greetText
      ? [
          { speaker, expression: 'happy', text: greetText, side: 'right' },
          ...(baseLines ?? [{ speaker, expression: npcExpression, text: fallbackText, side: 'right' }]),
        ]
      : baseLines;

    this.game.events.emit('ui:dialog', {
      speaker,
      npcId,
      npcExpression: greetText ? 'happy' : npcExpression,
      text: greetText ?? fallbackText,
      lines,
    });
  }

  private tryLaunchActivity(
    activityId: ActivityId,
    sceneKey: string,
    speaker: string,
    npcId: CharacterId,
    npcExpression: string,
    readyText: string,
    confirmLabel: string,
    lines?: DialogLine[]
  ): void {
    audioEngine.sfxInteract();
    let greetText: string | null = null;
    if (npcId !== 'rizal') {
      greetText = this.consumeGreetingContinuity(npcId);
    }

    const check = canStartActivity(activityId, gameState);
    if (!check.allowed) {
      const reasonText = check.reason ?? 'Aktivitas ini belum tersedia pada jam sekarang.';
      this.game.events.emit('ui:dialog', {
        speaker,
        npcId,
        npcExpression: greetText ? 'happy' : 'neutral',
        text: greetText ?? reasonText,
        lines: greetText
          ? [
              { speaker, expression: 'happy', text: greetText, side: 'right' },
              { speaker, expression: 'neutral', text: reasonText, side: 'right' },
            ]
          : undefined,
      });
      return;
    }

    const finalLines: DialogLine[] | undefined = greetText
      ? [
          { speaker, expression: 'happy', text: greetText, side: 'right' },
          ...(lines ?? [{ speaker, expression: npcExpression, text: readyText, side: 'right' }]),
        ]
      : lines;

    this.game.events.emit('ui:dialog', {
      speaker,
      npcId,
      npcExpression: greetText ? 'happy' : npcExpression,
      text: greetText ?? readyText,
      lines: finalLines,
      confirmLabel,
      onConfirm: () => this.launchMiniGame(sceneKey),
    });
  }

  private buildPlayer(): void {
    this.player = this.physics.add.sprite(this.spawnPos.x, this.spawnPos.y, 'rizal', 0);
    this.player.setOrigin(0.5, 1);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(14, 10);
    body.setOffset(9, 36);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(this.player.y);
    this.player.anims.play('rizal-idle-down', true);
  }

  private buildWorldUI(): void {
    this.promptBox = this.add.container(0, 0).setDepth(7500).setVisible(false);
    this.promptBg = this.add
      .rectangle(0, 0, 120, 18, 0x1a0e08, 0.94)
      .setStrokeStyle(1, 0xffd84d);
    this.promptText = this.add
      .text(0, 0, '[E]', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#ffe599',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.promptBox.add([this.promptBg, this.promptText]);

    // Kincir Air progress bar
    this.kincirBarContainer = this.add
      .container(LANDMARKS.kincirAirInteract.x, LANDMARKS.kincirAirInteract.y - 34)
      .setDepth(7600)
      .setVisible(false);
    const kBg = this.add
      .rectangle(0, 0, 68, 10, 0x160c08, 0.94)
      .setStrokeStyle(1, 0x64b5f6);
    this.kincirBarFill = this.add.rectangle(-32, 0, 0, 6, 0x29b6f6).setOrigin(0, 0.5);
    const kTxt = this.add
      .text(0, -10, 'Membuka Kincir Air...', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#b3e5fc',
        backgroundColor: '#101b24c8',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5);
    this.kincirBarContainer.add([kBg, this.kincirBarFill, kTxt]);

    // AI Debug Sensor Graphics
    this.debugGraphics = this.add.graphics().setDepth(8500);
  }

  private setupCameraAndTint(): void {
    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD_SIZE, WORLD_SIZE);
    cam.setZoom(2);
    cam.startFollow(this.player, true, 0.14, 0.14);
    cam.roundPixels = true;

    this.atmosphere = new DayAtmosphereOverlay(this, {
      depth: 9000,
      intensityScale: 1.0,
    });
  }

  private setupInput(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    this.cursors = kb.createCursorKeys();
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyShift = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT);
    this.keyE = kb.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.keyG = kb.addKey(Phaser.Input.Keyboard.KeyCodes.G);
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.keyF2 = kb.addKey(Phaser.Input.Keyboard.KeyCodes.F2);

    this.input.on(
      'pointerdown',
      (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        this.ensureAudioStarted();
        if (!pointer.leftButtonDown() || this.isInputBlocked()) return;

        // If click already replied to an active Lapis 1 greeting bubble/sprite, don't trigger interact/hotbar
        if (this.lastGreetClickTime === pointer.downTime) {
          return;
        }
        if (
          this.activeGreeting &&
          (currentlyOver.includes(this.activeGreeting.hitArea) ||
            currentlyOver.includes(this.activeGreeting.npc.sprite))
        ) {
          this.lastGreetClickTime = pointer.downTime;
          this.resolveActiveGreeting('REPLIED');
          return;
        }

        this.tryInteractOrUseItem();
      }
    );
  }

  private ensureAudioStarted(): void {
    if (this.audioStarted) return;
    this.audioStarted = true;
    audioEngine.unlock();
    audioEngine.startNagariBgm(gameState.timeOfDay);
  }

  private handleSipakThrowResult = (payload: { playerRole: SipakRole }): void => {
    this.startSipakPhase2(payload.playerRole);
  };

  private emitQuestAndSocialRewards(params: {
    activityId?: ActivityId;
    won?: boolean;
    summary?: string;
    paddySold?: boolean;
  }): void {
    const relNotes: string[] = [];
    if (params.activityId) {
      relNotes.push(
        ...awardActivitySocialBonus(params.activityId, Boolean(params.won), params.summary)
      );
    }

    const mq = questState.evaluateMainQuestTriggers({
      day: gameState.day,
      paddySold: params.paddySold,
      completedActivityId: params.activityId,
      cultureCount: gameState.unlockedCultureIds.length,
    });
    if (mq) {
      const mqRel = applyMainQuestRewards(mq);
      const suffix = mqRel.length > 0 ? ` (${mqRel.join(', ')})` : '';
      this.game.events.emit('ui:toast', `Misi Utama Selesai: ${mq.title}!${suffix}`, '#86efac');
    }

    const doneSides = questState.evaluateSideQuestTriggers({
      day: gameState.day,
      getFriendship: (id) => socialState.getState(id).friendship,
      completedActivityId: params.activityId,
      paddySold: params.paddySold,
    });
    for (const sq of doneSides) {
      this.game.events.emit('ui:toast', `Lapor tugas: ${sq.title}`, '#fde047');
    }

    if (relNotes.length > 0) {
      this.game.events.emit('ui:toast', `Relasi: ${relNotes.join(' • ')}`, '#86efac');
    }
  }

  private handleMinigameDone = (payload: {
    game: ActivityId;
    won: boolean;
    summary: string;
  }): void => {
    this.refreshSawahTexture();
    this.refreshTimeTint();
    questState.recordActivityEvent(payload.summary);
    this.emitQuestAndSocialRewards({
      activityId: payload.game,
      won: payload.won,
      summary: payload.summary,
    });
    this.game.events.emit(
      'ui:toast',
      payload.summary,
      payload.won ? '#a5d6a7' : '#ffcc80'
    );
  };

  private handleDebugPaddy = (): void => {
    this.refreshSawahTexture();
  };

  private registerEventBus(): void {
    const bus = this.game.events;
    bus.on('outdoor:sipak-throw-result', this.handleSipakThrowResult);
    bus.on('outdoor:minigame-done', this.handleMinigameDone);
    bus.on('outdoor:debug-paddy', this.handleDebugPaddy);
  }

  private cleanupEventBus(): void {
    const bus = this.game.events;
    bus.off('outdoor:sipak-throw-result', this.handleSipakThrowResult);
    bus.off('outdoor:minigame-done', this.handleMinigameDone);
    bus.off('outdoor:debug-paddy', this.handleDebugPaddy);
  }

  private refreshSawahTexture(): void {
    if (!this.sawahSprite) return;
    const st = gameState.paddyState;
    let key = 'sawah-IDLE';
    if (st === 'PLOWED') key = 'sawah-PLOWED';
    else if (st === 'PLANTED') key = 'sawah-PLANTED';
    else if (st === 'WATERED') key = 'sawah-WATERED';
    else if (st === 'GROWING') {
      key = gameState.paddyGrowthDay <= 1 ? 'sawah-GROWING-1' : 'sawah-GROWING-2';
    } else if (st === 'READY_TO_HARVEST') {
      key = 'sawah-READY_TO_HARVEST';
    }
    if (this.textures.exists(key)) {
      this.sawahSprite.setTexture(key);
    }
  }

  private refreshTimeTint(): void {
    if (!this.atmosphere) return;
    const atmo = this.atmosphere.apply(gameState.minuteOfDay);
    this.lanternBaseAlpha = atmo.lanternAlpha;
    this.fireflyAlphaScale = atmo.fireflyAlpha;

    if (this.lanternBaseAlpha <= 0.01) {
      this.lanternBaseAlpha = 0;
      for (const l of this.lanternGlows) {
        l.sprite.setVisible(false);
      }
    }
    if (this.fireflyAlphaScale <= 0.01) {
      this.fireflyAlphaScale = 0;
      for (const ff of this.fireflies) {
        ff.sprite.setVisible(false);
      }
    }
  }

  private updateRealTimeClock(delta: number): void {
    if (this.midnightTriggered || this.prologue?.isActive || isStoryClockLocked(gameState)) {
      return;
    }
    const cap = getEffectiveClockCap(gameState);
    const tick = gameState.tickClock(delta, cap);

    if (tick.minuteChanged) {
      this.refreshTimeTint();
    }

    if (
      !tick.hitMidnight &&
      gameState.minuteOfDay >= LATE_NIGHT_WARNING_MINUTE &&
      this.lateNightWarnedDay !== gameState.day
    ) {
      this.lateNightWarnedDay = gameState.day;
      this.game.events.emit(
        'ui:toast',
        'Sudah larut malam (21:00)! Segera pulang ke Surau sebelum pukul 24:00.',
        '#ffcc80'
      );
    } else if (tick.phaseChanged && !tick.hitMidnight) {
      const phaseLabels: Record<'PAGI' | 'SIANG' | 'SORE' | 'MALAM', string> = {
        PAGI: 'Hari beranjak PAGI.',
        SIANG: 'Waktu memasuki SIANG — warga mulai ramai di luar!',
        SORE: 'Waktu memasuki SORE — waktunya Sipak Tekong & Malandik!',
        MALAM: 'Hari memasuki MALAM — waktunya Latihan Silek di Surau!',
      };
      this.game.events.emit('ui:toast', phaseLabels[tick.timeOfDay], '#ffe082');
    }

    if (tick.hitMidnight && cap >= DAY_END_MINUTE) {
      this.triggerMidnightPassOut();
    }
  }

  private triggerMidnightPassOut(): void {
    if (this.transitioning || this.midnightTriggered) return;
    this.midnightTriggered = true;
    this.transitioning = true;

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.promptBox.setVisible(false);
    audioEngine.sfxSleep();

    this.game.events.emit(
      'ui:toast',
      'Pukul 24:00! Rizal ketiduran dan diantar pulang ke Surau...',
      '#90caf9'
    );

    this.cameras.main.fadeOut(500, 8, 10, 26);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      gameState.sleepAtSurau(70);
      this.scene.start('SurauScene', { wakeReason: 'midnight_passout' });
    });
  }

  private isInputBlocked(): boolean {
    const closedAt = Number(this.registry.get('uiModalClosedAt') ?? 0);
    return (
      this.transitioning ||
      this.harvestGathering ||
      Boolean(this.prologue?.isActive) ||
      Boolean(this.registry.get('uiModalOpen')) ||
      Date.now() - closedAt < 180
    );
  }

  update(time: number, delta: number): void {
    this.updateAmbientEffects(time, delta);

    const body = this.player.body as Phaser.Physics.Arcade.Body;

    if (import.meta.env.DEV && Phaser.Input.Keyboard.JustDown(this.keyF2)) {
      this.sipakDebugOn = !this.sipakDebugOn;
      this.game.events.emit(
        'ui:toast',
        `Debug Sensor AI [F2]: ${this.sipakDebugOn ? 'AKTIF' : 'NONAKTIF'}`,
        '#80deea'
      );
      if (!this.sipakDebugOn) {
        this.debugGraphics.clear();
        if (this.sipak) {
          this.sipak.aiStateLabel.setVisible(false);
        }
      }
    }

    if (this.isInputBlocked()) {
      this.input.keyboard?.resetKeys();
      body.setVelocity(0, 0);
      this.player.anims.play(`rizal-idle-${this.facing}`, true);
      this.promptBox.setVisible(false);
      this.kincirBarContainer.setVisible(false);
      audioEngine.setFootsteps(false);
      // Living world: talking NPC stops & faces Rizal while OTHER villagers keep wandering!
      if (!this.transitioning && !this.harvestGathering && !this.sipak?.active && !this.prologue?.isActive) {
        this.updateLivingNpcs(time, delta, true);
      }
      return;
    }

    // Player movement (frozen if Seeker during Sipak Tekong countdown)
    const frozenForSipak =
      this.sipak !== null &&
      this.sipak.active &&
      this.sipak.phase === 'COUNTDOWN' &&
      this.sipak.playerRole === 'SEEKER';

    let vx = 0;
    let vy = 0;
    if (!frozenForSipak) {
      if (this.cursors.left.isDown || this.keyA.isDown) vx -= 1;
      if (this.cursors.right.isDown || this.keyD.isDown) vx += 1;
      if (this.cursors.up.isDown || this.keyW.isDown) vy -= 1;
      if (this.cursors.down.isDown || this.keyS.isDown) vy += 1;
    }

    const moving = vx !== 0 || vy !== 0;
    if (moving) {
      this.ensureAudioStarted();
    }
    const sprinting = moving && this.keyShift.isDown && gameState.stamina > 2;
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    const movedDist = Math.hypot(this.player.x - this.lastPlayerX, this.player.y - this.lastPlayerY);
    this.lastPlayerX = this.player.x;
    this.lastPlayerY = this.player.y;
    audioEngine.setFootsteps(moving && movedDist > 0.2, sprinting);
    this.player.anims.timeScale = sprinting ? 1.25 : 1.0;

    if (moving) {
      const len = Math.hypot(vx, vy);
      body.setVelocity((vx / len) * speed, (vy / len) * speed);
      if (Math.abs(vx) > Math.abs(vy)) {
        this.facing = vx < 0 ? 'left' : 'right';
      } else {
        this.facing = vy < 0 ? 'up' : 'down';
      }
      const blockedX = vx === 0 || (vx < 0 ? body.blocked.left : body.blocked.right);
      const blockedY = vy === 0 || (vy < 0 ? body.blocked.up : body.blocked.down);
      const blocked = blockedX && blockedY;
      this.player.anims.play(`rizal-${blocked ? 'idle' : 'walk'}-${this.facing}`, true);
      if (sprinting && !blocked) {
        gameState.consumeStamina((delta / 1000) * 12);
      }
    } else {
      body.setVelocity(0, 0);
      this.player.anims.play(`rizal-idle-${this.facing}`, true);
    }

    this.player.setDepth(this.player.y);

    // Update Sipak Tekong Phase 2 if active (waktu dijeda; warga lain tetap berjalan tanpa bubble sapaan)
    if (this.sipak && this.sipak.active) {
      this.updateLivingNpcs(time, delta, true);
      this.updateSipakMatch(time, delta, sprinting);
      return;
    }

    this.updateRealTimeClock(delta);
    if (this.transitioning) {
      return;
    }

    // Living NPC movement FSM + Lapis 1 Greeting Bubble system
    this.updateLivingNpcs(time, delta, false);

    // Nearest interactable (uses live synced NPC positions)
    this.updateNearestInteractable();

    // Handle hold-to-open Kincir Air when standing near waterwheel & sawah is PLANTED
    this.updateKincirAirHold(delta);

    if (this.activeGreeting && Phaser.Input.Keyboard.JustDown(this.keyG)) {
      this.ensureAudioStarted();
      this.resolveActiveGreeting('REPLIED');
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyE) || Phaser.Input.Keyboard.JustDown(this.keySpace)) {
      this.ensureAudioStarted();
      this.tryInteractOrUseItem();
    }
  }

  private updateNearestInteractable(): void {
    let best: InteractableDef | null = null;
    let bestDist = Infinity;

    for (const item of this.interactables) {
      if (item.id === 'quest_intan_clip' && questState.getSideQuestStatus('sq_intan_barang') !== 'ACTIVE') continue;
      if (item.id === 'alek_nagari' && questState.getActiveMainQuest(gameState.day)?.triggerType !== 'alek_ready') continue;
      if (this.sipak?.active && item.disabledDuringSipak) continue;
      const boundNpc = this.npcVisuals.find((n) => n.interactableId === item.id);
      if (boundNpc && !boundNpc.sprite.visible) continue;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, item.x, item.y);
      if (d <= item.radius && d < bestDist) {
        if (boundNpc && !hasLineOfSight(this.player, boundNpc, this.losGrid, TILE_SIZE)) continue;
        best = item;
        bestDist = d;
      }
    }

    this.nearestInteractable = best;
    if (best) {
      const npc = this.npcVisuals.find((n) => n.interactableId === best.id);
      const quest = questState.getActiveMainQuest(gameState.day);
      const storyTarget = npc && (quest?.targetNpcIds?.includes(npc.npcId) ||
        (npc.npcId === 'datuak_rajo_mudo' && (quest?.triggerType === 'alek_ready' || quest?.triggerType === 'epilog')));
      const label = npc && !hasKnownIdentity(npc.npcId) ? 'Berkenalan' : best.getLabel();
      this.promptText.setText(`[E] ${storyTarget ? 'Misi: ' : ''}${label}`);
      this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
      const isNpc = best.id.startsWith('npc_') || best.id === 'lapau';
      const yOffset = best.promptYOffset ?? (isNpc ? 56 : 44);
      const margin = this.promptText.width / 2 + 9;
      const px = Math.round(Phaser.Math.Clamp(best.x, margin, WORLD_SIZE - margin));
      const py = Math.round(Math.max(24, best.y - yOffset));
      this.promptBox.setPosition(px, py);
      this.promptBox.setVisible(true);
    } else {
      this.promptBox.setVisible(false);
    }

    // Show clean NPC name tags only when nearby & not already showing promptBox or speech bubble for that NPC
    for (const npc of this.npcVisuals) {
      if (!npc.sprite.visible || this.sipak?.active) {
        npc.label.setVisible(false);
        continue;
      }
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, npc.x, npc.y);
      const suppressedByPrompt = best?.id === npc.interactableId;
      const suppressedByBubble =
        this.activeGreeting?.npc === npc ||
        this.reactionBubbles.some((rb) => rb.npc === npc);
      npc.label.setVisible(hasKnownIdentity(npc.npcId) && dist <= 135 && !suppressedByPrompt && !suppressedByBubble);
    }
  }

  private updateKincirAirHold(delta: number): void {
    const nearKincir = this.nearestInteractable?.id === 'kincir_air';
    const canWater = nearKincir && gameState.paddyState === 'PLANTED';
    const holding =
      canWater &&
      (this.keyE.isDown ||
        this.keySpace.isDown ||
        this.input.activePointer.leftButtonDown());

    if (holding) {
      if (this.waterwheelSprite) {
        this.waterwheelSprite.anims.timeScale = 2.0;
      }
      this.kincirHoldMs += delta;
      this.kincirWaterTick += delta;
      if (this.kincirWaterTick >= 420) {
        this.kincirWaterTick = 0;
        audioEngine.sfxWater();
        this.spawnKincirSplashBurst();
      }
      const pct = Phaser.Math.Clamp(this.kincirHoldMs / KINCIR_HOLD_MS, 0, 1);
      this.kincirBarContainer.setVisible(true);
      this.kincirBarFill.width = Math.round(64 * pct);

      if (this.kincirHoldMs >= KINCIR_HOLD_MS) {
        this.kincirHoldMs = 0;
        this.kincirBarContainer.setVisible(false);
        gameState.consumeStamina(6);
        gameState.setPaddyState('WATERED');
        questState.recordActivityEvent('Berhasil mengairi sawah dengan Kincir Air.');
        const mq = questState.evaluateMainQuestTriggers({
          day: gameState.day,
          paddyPlantedOrWatered: true,
          cultureCount: gameState.unlockedCultureIds.length,
        });
        if (mq) {
          if (mq.rewardMoney) gameState.addMoney(mq.rewardMoney);
          this.game.events.emit('ui:toast', `Misi Utama Selesai: ${mq.title}!`, '#86efac');
        }
        audioEngine.sfxWater();
        this.spawnKincirSplashBurst();
        this.game.events.emit(
          'ui:toast',
          'Kincir Air terbuka! Sawah terairi. Padi bertumbuh setiap hari.',
          '#81d4fa'
        );
      }
    } else {
      if (this.waterwheelSprite) {
        this.waterwheelSprite.anims.timeScale = gameState.paddyState === 'WATERED' ? 1.25 : 1.0;
      }
      if (this.kincirHoldMs > 0) {
        this.kincirHoldMs = Math.max(0, this.kincirHoldMs - delta * 2);
      }
      this.kincirBarContainer.setVisible(false);
    }
  }

  private spawnKincirSplashBurst(): void {
    if (!this.textures.exists('fx-splash')) return;
    for (let i = 0; i < 4; i++) {
      const sx = 121 + Phaser.Math.Between(-24, 24);
      const sy = 630 + Phaser.Math.Between(-4, 6);
      const drop = this.add
        .image(sx, sy, 'fx-splash')
        .setDepth(636)
        .setScale(0.9)
        .setAlpha(0.95);
      this.tweens.add({
        targets: drop,
        x: sx + Phaser.Math.Between(-16, 16),
        y: sy - Phaser.Math.Between(12, 24),
        alpha: 0,
        scale: 1.3,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => drop.destroy(),
      });
    }
  }

  private tryInteractOrUseItem(): void {
    if (this.sipak?.active) {
      this.tryPlayerSipakTag();
      return;
    }

    // Active hotbar Slot 5 (Makanan Lapau) & Slot 6 (Buku Budaya) if not interacting with an object
    if (this.nearestInteractable) {
      this.nearestInteractable.onInteract();
      return;
    }

    const slot = gameState.hotbarSlot;
    if (slot === 4) {
      if (gameState.inventory.makananLapau <= 0) {
        this.game.events.emit(
          'ui:toast',
          'Makanan Lapau kosong! Beli dulu di Lapau (tenggara kampung).',
          '#ffcc80'
        );
      } else if (gameState.stamina >= 100) {
        this.game.events.emit('ui:toast', 'Stamina sudah penuh (100)!', '#a5d6a7');
      } else {
        gameState.consumeMakanan(1);
        gameState.restoreStamina(35);
        audioEngine.sfxInteract();
        this.game.events.emit('ui:toast', 'Makan Makanan Lapau: +35 Stamina!', '#a5d6a7');
      }
    } else if (slot === 5) {
      audioEngine.sfxInteract();
      this.game.events.emit('ui:toggle-encyclopedia');
    }
  }

  private interactSawah(): void {
    const st = gameState.paddyState;
    const slot = gameState.hotbarSlot;

    if (st === 'IDLE') {
      if (slot !== 0) {
        this.game.events.emit(
          'ui:toast',
          'Pilih Slot [1] Cangkul untuk menggemburkan tanah sawah!',
          '#ffcc80'
        );
        return;
      }
      if (gameState.stamina < 5) {
        this.game.events.emit('ui:toast', 'Stamina habis! Makan atau tidur di Surau.', '#ef9a9a');
        return;
      }
      gameState.consumeStamina(8);
      gameState.setPaddyState('PLOWED');
      this.spawnFarmingBurst(0x9c7248, 8);
      audioEngine.sfxHoe();
      this.game.events.emit(
        'ui:toast',
        'Tanah sawah digemburkan! Selanjutnya gunakan Slot [2] Bibit Padi.',
        '#ffe082'
      );
      return;
    }

    if (st === 'PLOWED') {
      if (slot !== 1) {
        this.game.events.emit(
          'ui:toast',
          'Pilih Slot [2] Bibit Padi untuk menanam di sawah!',
          '#ffcc80'
        );
        return;
      }
      gameState.consumeStamina(8);
      gameState.setPaddyState('PLANTED');
      this.spawnFarmingBurst(0x8bc34a, 8);
      audioEngine.sfxInteract();
      this.game.events.emit(
        'ui:toast',
        'Bibit ditanam! Pergi ke Kincir Air di utara sawah & tahan [E] 1.5 detik.',
        '#a5d6a7'
      );
      return;
    }

    if (st === 'PLANTED') {
      this.game.events.emit(
        'ui:toast',
        'Sawah butuh air! Tahan [E] di Kincir Air sebelah utara sawah.',
        '#81d4fa'
      );
      return;
    }

    if (st === 'WATERED' || st === 'GROWING') {
      this.game.events.emit(
        'ui:toast',
        `Padi sedang tumbuh (Hari ${gameState.paddyGrowthDay}/3). Periksa lagi setelah tidur di Surau.`,
        '#c5e1a5'
      );
      return;
    }

    if (st === 'READY_TO_HARVEST') {
      if (slot !== 2) {
        this.game.events.emit(
          'ui:toast',
          'Padi sudah menguning! Pilih Slot [3] Sabit untuk memanen.',
          '#ffe082'
        );
        return;
      }
      const harvest = gameState.harvestPaddy();
      if (!harvest) {
        this.game.events.emit('ui:toast', 'Butuh 10 stamina untuk panen.', '#ffcc80');
        return;
      }
      this.spawnFarmingBurst(0xffd54f, 10);
      audioEngine.sfxHarvest();
      if (harvest === 'first') this.playFirstHarvestGathering();
      this.game.events.emit(
        'ui:toast',
        'Panen berhasil! +1 Gabah Padi. Bawa ke Rangkiang di timur laut!',
        '#ffe082'
      );
    }
  }

  private playFirstHarvestGathering(): void {
    this.harvestGathering = true;
    this.clearActiveGreetingWithoutPenalty();
    const camera = this.cameras.main;
    const cast = ['mak_darman', 'farel', 'bagas', 'rehan', 'diki'] as const;
    const spots = [{ x: 220, y: 672 }, { x: 233, y: 708 }, { x: 227, y: 685 }, { x: 220, y: 728 }, { x: 247, y: 728 }];
    const actors = cast.map((id, i) => {
      const original = this.npcVisuals.find((npc) => npc.npcId === id);
      original?.sprite.setVisible(false);
      original?.label.setVisible(false);
      const point = spots[i];
      const actor = this.add.sprite(216 + i * 10, 746, id, 24).setOrigin(0.5, 1).setDepth(746);
      actor.play(`${id}-walk-up`, true);
      this.tweens.add({ targets: actor, ...point, duration: 640 + i * 90,
        onUpdate: () => actor.setDepth(actor.y), onComplete: () => actor.play(`${id}-idle-left`, true) });
      return actor;
    });
    camera.stopFollow();
    camera.pan(214, 700, 780, 'Sine.easeInOut');
    this.time.delayedCall(1050, () => {
      const voice = !audioEngine.isMuted() && this.cache.audio.exists('sfx-first-harvest-voice')
        ? this.sound.add('sfx-first-harvest-voice', { volume: 0.85 })
        : null;
      const stopVoice = () => voice?.destroy();
      if (voice) this.events.once(Phaser.Scenes.Events.SHUTDOWN, stopVoice);
      const resume = () => {
        this.events.off(Phaser.Scenes.Events.SHUTDOWN, stopVoice);
        stopVoice();
        this.harvestGathering = false;
        actors.forEach((actor) => actor.destroy());
        camera.startFollow(this.player, true, 0.12, 0.12);
      };
      const darman = hasKnownIdentity('mak_darman') ? 'Mak Darman' : 'Petani';
      this.game.events.emit('ui:dialog', {
        speaker: 'Panen Pertama Rizal', text: 'Warga berkumpul di tepi sawah.',
        lines: [
          { speaker: 'Rizal', side: 'left', expression: 'happy', text: 'Akhirnya panen juga! Eh, kok pada datang?' },
          { speaker: 'Warga', text: 'Sato ang, Parid!' },
          { speaker: darman, expression: 'annoyed', text: 'Hoi! Jan barame-rame di petak! Padi nan alun disabik tu bisa tapijak!' },
          { speaker: 'Rizal', side: 'left', expression: 'awkward', text: 'Maaf, Mak. Ayo minggir dulu, nanti kita angkat gabahnya bareng.' },
          { speaker: darman, expression: 'neutral', text: 'Nah, bantu bawa hasil panen ka Rangkiang. Di jalan baru boleh ribut.' },
        ],
        onLine: (index: number) => {
          if (index === 1) voice?.play();
          else if (index > 1 && voice?.isPlaying) voice.stop();
        },
        confirmLabel: 'Lanjut', onConfirm: resume, onCancel: resume,
      });
    });
  }

  private spawnFarmingBurst(color: number, count: number): void {
    const cx = LANDMARKS.sawahRect.x + LANDMARKS.sawahRect.w * 0.65;
    const cy = LANDMARKS.sawahRect.y + LANDMARKS.sawahRect.h * 0.5;
    for (let i = 0; i < count; i++) {
      const px = cx + Phaser.Math.Between(-28, 28);
      const py = cy + Phaser.Math.Between(-16, 16);
      const p = this.add.circle(px, py, Phaser.Math.Between(2, 3), color, 0.95).setDepth(7000);
      this.tweens.add({
        targets: p,
        x: px + Phaser.Math.Between(-18, 18),
        y: py - Phaser.Math.Between(14, 28),
        alpha: 0,
        scale: 0.4,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: () => p.destroy(),
      });
    }
  }

  private interactRangkiang(): void {
    if (gameState.inventory.gabah <= 0) {
      this.game.events.emit(
        'ui:toast',
        'Rangkiang penyimpanan padi. Panen Gabah di sawah dulu untuk disetor!',
        '#ffcc80'
      );
      return;
    }
    gameState.consumeGabah(1);
    gameState.addMoney(2500);
    gameState.markActivityDone('nanam_padi');
    questState.recordActivityEvent('Menyetor gabah hasil panen ke Rangkiang.');
    this.emitQuestAndSocialRewards({
      activityId: 'nanam_padi',
      won: true,
      paddySold: true,
      summary: 'Menyetor gabah hasil panen ke Rangkiang.',
    });
    gameState.advanceMinutes(
      getActivityDurationMinutes('nanam_padi'),
      getEffectiveClockCap(gameState)
    );
    audioEngine.sfxCoin();
    this.game.events.emit(
      'ui:toast',
      'Gabah disetor ke Rangkiang! +Rp 2.500 (Aktivitas Nanam Padi selesai!)',
      '#a5d6a7'
    );
  }

  private enterInterior(sceneKey: 'RumahGadangScene' | 'SurauScene' | 'LapauScene'): void {
    if (this.transitioning) return;
    this.transitioning = true;
    audioEngine.sfxInteract();
    this.cameras.main.fadeOut(300, 12, 10, 8);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(sceneKey, {});
    });
  }

  private launchMiniGame(sceneKey: string): void {
    if (this.transitioning) return;
    this.clearActiveGreetingWithoutPenalty();
    this.clearAllReactionBubbles();
    this.input.keyboard?.resetKeys();
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.promptBox.setVisible(false);
    this.scene.pause();
    this.scene.launch(sceneKey);
  }

  // =========================================================================
  // LIVING NPC MOVEMENT FSM & LAPIS 1 GREETING BUBBLE SYSTEM
  // =========================================================================

  private updateLivingNpcs(time: number, delta: number, inputBlocked: boolean): void {
    const activeDialogNpcId = (this.registry.get('activeDialogNpcId') as string | null) ?? null;
    const playerPos = { x: this.player.x, y: this.player.y };
    const timeOfDay = gameState.timeOfDay;

    for (const npc of this.npcVisuals) {
      const location = getNpcLocation(npc.npcId, timeOfDay, gameState.minuteOfDay);
      if (npc.scheduledLocation !== location) {
        const previous = npc.scheduledLocation;
        npc.scheduledLocation = location;
        if (location === 'outdoor' && previous && previous !== 'outdoor') {
          const door = NPC_DOORWAYS[previous];
          npc.ai.setPosition(door.x, door.y);
          npc.ai.setMeetupTarget(null);
          npc.doorway = undefined;
        } else if (previous === 'outdoor' && location !== 'outdoor') {
          npc.doorway = NPC_DOORWAYS[location];
          if (this.activeGreeting?.npc === npc) this.clearActiveGreetingWithoutPenalty();
          npc.ai.setMeetupTarget(npc.doorway);
        } else if (location !== 'outdoor' && npc.doorway) {
          npc.doorway = NPC_DOORWAYS[location];
          npc.ai.setMeetupTarget(npc.doorway);
        }
      }
      if (npc.doorway && Phaser.Math.Distance.BetweenPoints(npc.ai.getPosition(), npc.doorway) <= 14) {
        npc.doorway = undefined;
        npc.ai.setMeetupTarget(null);
      }
      const shouldBeOutdoor = (location === 'outdoor' || Boolean(npc.doorway)) &&
        !(this.sipak?.active && npc.npcId === 'diki');
      if (npc.sprite.visible !== shouldBeOutdoor) {
        npc.sprite.setVisible(shouldBeOutdoor);
        if (!shouldBeOutdoor) {
          npc.label.setVisible(false);
        }
      }
      if (!shouldBeOutdoor) continue;

      const isTalkingToPlayer = activeDialogNpcId === npc.npcId;
      const res = npc.ai.update({
        deltaMs: delta,
        nowMs: time,
        timeOfDay,
        playerPos,
        isTalkingToPlayer,
        paused: false,
      });

      // Soft NPC-to-NPC separation so villagers don't stack on top of each other
      let renderX = res.x;
      let renderY = res.y;
      if (!isTalkingToPlayer && res.moving) {
        for (const other of this.npcVisuals) {
          if (other === npc || !other.sprite.visible) continue;
          const dx = renderX - other.x;
          const dy = renderY - other.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.1 && dist < 16) {
            const push = (16 - dist) * 0.25;
            const nx = renderX + (dx / dist) * push;
            const ny = renderY + (dy / dist) * push;
            const tx = Math.floor(nx / TILE_SIZE);
            const ty = Math.floor(ny / TILE_SIZE);
            if (this.collisionGrid[ty]?.[tx] === 0) {
              renderX = nx;
              renderY = ny;
            }
          }
        }
      }

      npc.x = renderX;
      npc.y = renderY;
      npc.sprite.setPosition(renderX, renderY);
      npc.sprite.setDepth(renderY);
      npc.label.setPosition(Math.round(renderX), Math.round(renderY - 46));
      npc.sprite.anims.timeScale = res.moving
        ? Math.max(0.75, Math.min(1.25, (OUTDOOR_NPC_SPEEDS[npc.npcId] ?? 42) / 42))
        : 1.0;

      // Keep corresponding InteractableDef live-synced so [E] always follows moving NPCs
      const interactable = this.interactables.find((it) => it.id === npc.interactableId);
      if (interactable) {
        interactable.x = renderX;
        interactable.y = renderY;
      }

      // Directional walk / idle animations
      this.playNpcAnim(npc, res.moving, res.facing);

      // Lapis 1 Greeting proximity evaluation (strictly disabled when inputBlocked or Sipak active)
      if (!npc.doorway && !inputBlocked && !this.sipak?.active) {
        this.evaluateNpcGreetingProximity(npc, time, res.facingRad);
      }
    }

    this.updateActiveGreetingBubble(delta, inputBlocked);
    this.updateReactionBubbles(delta);
  }

  private playNpcAnim(npc: NpcVisual, moving: boolean, facing: FacingDirection): void {
    const targetKey = moving
      ? `${npc.npcId}-walk-${facing}`
      : `${npc.npcId}-idle-${facing}`;

    if (this.anims.exists(targetKey)) {
      npc.sprite.anims.play(targetKey, true);
    } else if (this.anims.exists(`${npc.npcId}-idle`)) {
      npc.sprite.anims.play(`${npc.npcId}-idle`, true);
    }
  }

  private isPlayerInGreetViewBox(npc: NpcVisual, facingRad: number): boolean {
    const dx = this.player.x - npc.x;
    const dy = this.player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    if (dist > GREET_PROXIMITY_PX) return false;
    if (dist <= GREET_CLOSE_RADIUS_PX) return true;

    const angleToPlayer = Math.atan2(dy, dx);
    const angleDiff = Math.abs(normalizeAngle(angleToPlayer - facingRad));
    return angleDiff <= GREET_VIEW_HALF_FOV_RAD;
  }

  private evaluateNpcGreetingProximity(npc: NpcVisual, nowMs: number, facingRad: number): void {
    const inRange = this.isPlayerInGreetViewBox(npc, facingRad);
    const justEntered = inRange && !npc.wasInGreetRange;
    npc.wasInGreetRange = inRange;

    if (!justEntered) return;
    if (this.activeGreeting) return;
    if (nowMs < this.nextGlobalGreetAllowedMs) return;
    if (nowMs - npc.lastApproachRollMs < GREET_APPROACH_COOLDOWN_MS) return;

    // Strict Lapis 1 rule: ONLY met NPCs who have not greeted today can trigger auto-greeting!
    const state = socialState.getState(npc.npcId);
    if (!state.hasMet || isFamilyNpc(npc.npcId) || state.greetedToday) return;
    if (!hasLineOfSight(npc, this.player, this.losGrid, TILE_SIZE)) return;

    npc.lastApproachRollMs = nowMs;
    if (Math.random() < GREET_CHANCE) {
      this.startNpcGreeting(npc, nowMs);
    }
  }

  private startNpcGreeting(npc: NpcVisual, nowMs: number): void {
    const pack = getNpcGreetingPack(npc.npcId);
    const greetText =
      pack.greetings[Math.floor(Math.random() * pack.greetings.length)] ?? `Oi Zal!`;

    npc.ai.enterGreet({ x: this.player.x, y: this.player.y });
    npc.lastGreetingText = greetText;
    npc.lastGreetingAtMs = nowMs;
    this.nextGlobalGreetAllowedMs =
      nowMs + Phaser.Math.Between(GREET_GLOBAL_COOLDOWN_MIN_MS, GREET_GLOBAL_COOLDOWN_MAX_MS);

    const bx = Math.round(Phaser.Math.Clamp(npc.x, 86, WORLD_SIZE - 86));
    const by = Math.round(Math.max(36, npc.y - 54));

    const container = this.add.container(bx, by).setDepth(8200);

    const msgText = this.add
      .text(0, -5, greetText, {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#231309',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);

    const hintText = this.add
      .text(0, 5, '[Klik / G] Sapa Balik', {
        fontFamily: 'monospace',
        fontSize: '6px',
        color: '#1b5e20',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0.5);

    const padX = 12;
    const bubbleW = Math.max(92, Math.round(Math.max(msgText.width, hintText.width) + padX));
    const bubbleH = 26;
    const timerMaxW = bubbleW - 8;

    const bg = this.add
      .rectangle(0, 0, bubbleW, bubbleH, 0xfff6dc, 0.97)
      .setStrokeStyle(1.5, 0x3b2110)
      .setInteractive({ useHandCursor: true });

    const tail = this.add
      .triangle(0, bubbleH / 2 + 2, -4, -3, 4, -3, 0, 3, 0xfff6dc)
      .setStrokeStyle(1, 0x3b2110);

    const timerTrack = this.add
      .rectangle(0, bubbleH / 2 - 2.5, timerMaxW, 2.5, 0x3b2110, 0.25)
      .setOrigin(0.5, 0.5);

    const timerFill = this.add
      .rectangle(-timerMaxW / 2, bubbleH / 2 - 2.5, timerMaxW, 2.5, 0x43a047, 1)
      .setOrigin(0, 0.5);

    container.add([tail, bg, msgText, hintText, timerTrack, timerFill]);
    container.setScale(0.75);
    this.tweens.add({
      targets: container,
      scale: 1,
      duration: 140,
      ease: 'Back.easeOut',
    });

    bg.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!pointer.leftButtonDown() || this.isInputBlocked() || this.sipak?.active) {
        return;
      }
      this.ensureAudioStarted();
      this.lastGreetClickTime = pointer.downTime;
      pointer.event?.stopPropagation();
      this.resolveActiveGreeting('REPLIED');
    });

    this.activeGreeting = {
      npc,
      text: greetText,
      container,
      hitArea: bg,
      timerFill,
      timerMaxW,
      remainingMs: GREET_DURATION_MS,
      durationMs: GREET_DURATION_MS,
    };
  }

  private updateActiveGreetingBubble(delta: number, inputBlocked: boolean): void {
    const active = this.activeGreeting;
    if (!active) return;

    // Follow NPC head smoothly
    const bx = Math.round(Phaser.Math.Clamp(active.npc.x, 86, WORLD_SIZE - 86));
    const by = Math.round(Math.max(36, active.npc.y - 54));
    active.container.setPosition(bx, by);

    // Pause countdown cleanly while a modal (e.g. Encyclopedia / another dialog) is open
    if (inputBlocked) return;

    active.remainingMs -= delta;
    const ratio = Phaser.Math.Clamp(active.remainingMs / active.durationMs, 0, 1);
    active.timerFill.width = Math.max(0, Math.round(active.timerMaxW * ratio));

    if (ratio <= 0.33) {
      active.timerFill.setFillStyle(0xe53935, 1);
    } else if (ratio <= 0.62) {
      active.timerFill.setFillStyle(0xfb8c00, 1);
    } else {
      active.timerFill.setFillStyle(0x43a047, 1);
    }

    if (active.remainingMs <= 0) {
      this.resolveActiveGreeting('IGNORED');
    }
  }

  private resolveActiveGreeting(
    action: 'REPLIED' | 'IGNORED',
    options?: { silentBubble?: boolean }
  ): void {
    const active = this.activeGreeting;
    if (!active) return;

    this.activeGreeting = null;
    const { npc } = active;
    active.container.destroy();
    npc.ai.exitGreet();

    if (action === 'REPLIED') {
      npc.lastGreetingAtMs = this.time.now;
    } else {
      npc.lastGreetingText = null;
    }

    const prevState = socialState.getState(npc.npcId);
    const localResult = socialState.applyGreetLocal(npc.npcId, action);
    void this.syncGreetToServer(npc.npcId, action, prevState);

    const pack = getNpcGreetingPack(npc.npcId);
    if (action === 'REPLIED') {
      audioEngine.sfxInteract();
      if (!options?.silentBubble) {
        const replyLine =
          pack.replied[Math.floor(Math.random() * pack.replied.length)] ?? 'Mantap, Zal!';
        this.spawnNpcReactionBubble(npc, replyLine, false, 1900);
      }
      const popupColor = localResult.scoreDelta > 0 ? '#69f0ae' : '#b9f6ca';
      this.spawnSocialDeltaPopup(npc.x, npc.y - 52, localResult.popupText, popupColor, false);
    } else {
      const ignoreLine =
        pack.ignored[Math.floor(Math.random() * pack.ignored.length)] ?? 'Sombong kali...';
      this.spawnNpcReactionBubble(npc, ignoreLine, true, 2300);
      this.spawnSocialDeltaPopup(npc.x, npc.y - 52, localResult.popupText, '#ff5252', true);
    }
  }

  private clearActiveGreetingWithoutPenalty(): void {
    if (!this.activeGreeting) return;
    const { npc, container } = this.activeGreeting;
    this.activeGreeting = null;
    container.destroy();
    npc.ai.exitGreet();
  }

  private consumeGreetingContinuity(npcId: NpcId): string | null {
    if (this.activeGreeting && this.activeGreeting.npc.npcId === npcId) {
      const greetText = this.activeGreeting.text;
      this.resolveActiveGreeting('REPLIED', { silentBubble: true });
      const npc = this.npcVisuals.find((n) => n.npcId === npcId);
      if (npc) npc.lastGreetingText = null;
      return greetText;
    }

    const npc = this.npcVisuals.find((n) => n.npcId === npcId);
    if (
      npc &&
      npc.lastGreetingText &&
      this.time.now - npc.lastGreetingAtMs <= GREET_CONTINUITY_WINDOW_MS
    ) {
      const greetText = npc.lastGreetingText;
      npc.lastGreetingText = null;
      return greetText;
    }
    return null;
  }

  private async syncGreetToServer(
    npcId: NpcId,
    action: 'REPLIED' | 'IGNORED',
    prevState: NpcSocialState
  ): Promise<void> {
    if (typeof fetch !== 'function') return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch('/api/npc/greet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          npcId,
          action,
          npcState: prevState,
        }),
        signal: controller.signal,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { friendship?: number };
      if (typeof data.friendship === 'number' && Number.isFinite(data.friendship)) {
        socialState.applyServerUpdate(npcId, {
          friendship: data.friendship,
          greetedToday: true,
          hasMet: true,
        });
      }
    } catch {
      // Offline / backend unavailable: local fallback already applied cleanly.
    } finally {
      window.clearTimeout(timer);
    }
  }

  private spawnNpcReactionBubble(
    npc: NpcVisual,
    text: string,
    isNegative: boolean,
    durationMs: number
  ): void {
    // Replace any existing reaction bubble on the same NPC
    for (let i = this.reactionBubbles.length - 1; i >= 0; i--) {
      if (this.reactionBubbles[i].npc === npc) {
        this.reactionBubbles[i].container.destroy();
        this.reactionBubbles.splice(i, 1);
      }
    }

    const bx = Math.round(Phaser.Math.Clamp(npc.x, 86, WORLD_SIZE - 86));
    const by = Math.round(Math.max(30, npc.y - 52));
    const container = this.add.container(bx, by).setDepth(8150);

    const txt = this.add
      .text(0, 0, text, {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: isNegative ? '#ffd6d6' : '#e8f5e9',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);

    const bgW = Math.max(76, Math.round(txt.width + 12));
    const bgH = 16;
    const bg = this.add
      .rectangle(0, 0, bgW, bgH, isNegative ? 0x3b1212 : 0x18301c, 0.94)
      .setStrokeStyle(1, isNegative ? 0xef5350 : 0x66bb6a);

    container.add([bg, txt]);
    this.reactionBubbles.push({
      npc,
      container,
      remainingMs: durationMs,
    });
  }

  private updateReactionBubbles(delta: number): void {
    for (let i = this.reactionBubbles.length - 1; i >= 0; i--) {
      const rb = this.reactionBubbles[i];
      rb.remainingMs -= delta;
      const bx = Math.round(Phaser.Math.Clamp(rb.npc.x, 86, WORLD_SIZE - 86));
      const by = Math.round(Math.max(30, rb.npc.y - 52));
      rb.container.setPosition(bx, by);
      if (rb.remainingMs <= 350) {
        rb.container.setAlpha(Math.max(0, rb.remainingMs / 350));
      }
      if (rb.remainingMs <= 0) {
        rb.container.destroy();
        this.reactionBubbles.splice(i, 1);
      }
    }
  }

  private clearAllReactionBubbles(): void {
    for (const rb of this.reactionBubbles) {
      rb.container.destroy();
    }
    this.reactionBubbles = [];
  }

  private spawnSocialDeltaPopup(
    x: number,
    y: number,
    text: string,
    color: string,
    shake: boolean
  ): void {
    const popup = this.add
      .text(Math.round(x), Math.round(y - 10), text, {
        fontFamily: 'monospace',
        fontSize: '9px',
        color,
        stroke: '#160b07',
        strokeThickness: 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(8350);

    if (shake) {
      this.tweens.add({
        targets: popup,
        x: popup.x + 3,
        duration: 55,
        yoyo: true,
        repeat: 3,
      });
    }

    this.tweens.add({
      targets: popup,
      y: popup.y - 24,
      alpha: 0,
      duration: shake ? 1550 : 1300,
      ease: 'Cubic.easeOut',
      onComplete: () => popup.destroy(),
    });
  }

  // =========================================================================
  // SIPAK TEKONG PHASE 2 (LIVE HIDE & CHASE WITH NON-CHEATING AI)
  // =========================================================================

  private startSipakPhase2(playerRole: SipakRole): void {
    this.clearActiveGreetingWithoutPenalty();
    this.clearAllReactionBubbles();
    this.cleanupSipakMatch(false);
    this.game.events.emit('ui:set-hud-visible', true);

    const aiRole: SipakRole = playerRole === 'SEEKER' ? 'HIDER' : 'SEEKER';
    const center = LANDMARKS.sipakTekongCenter;
    const sidePos: Point = { x: LANDMARKS.npcSipak.x, y: LANDMARKS.npcSipak.y };

    const playerStart = playerRole === 'SEEKER' ? center : sidePos;
    const aiStart = aiRole === 'SEEKER' ? center : sidePos;

    this.player.setPosition(playerStart.x, playerStart.y);
    (this.player.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);

    this.npcSipakSprite.setVisible(false);
    this.npcSipakLabel?.setVisible(false);
    for (const npc of this.npcVisuals) {
      npc.label.setVisible(false);
      if (npc.sprite.visible) {
        this.playNpcAnim(npc, false, npc.ai.getFacing());
      }
    }
    this.kalengSprite.setTexture(
      this.textures.exists('kaleng-fallen') ? 'kaleng-fallen' : 'kaleng-stack'
    );

    const aiSprite = this.physics.add.sprite(aiStart.x, aiStart.y, 'diki', 0);
    aiSprite.setOrigin(0.5, 1);
    const aiBody = aiSprite.body as Phaser.Physics.Arcade.Body;
    aiBody.setSize(14, 10);
    aiBody.setOffset(9, 36);
    aiSprite.setCollideWorldBounds(true);
    aiSprite.setDepth(aiSprite.y);
    this.physics.add.collider(aiSprite, this.walls);

    const aiBubbleText = this.add
      .text(aiStart.x, aiStart.y - 52, '', {
        fontFamily: 'monospace',
        fontSize: '14px',
        color: '#ffeb3b',
        stroke: '#1a0a06',
        strokeThickness: 3,
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 1)
      .setDepth(8600)
      .setVisible(false);

    const aiStateLabel = this.add
      .text(aiStart.x, aiStart.y + 10, '', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#80deea',
        backgroundColor: '#0e1821d8',
        padding: { x: 3, y: 1 },
      })
      .setOrigin(0.5, 0)
      .setDepth(8600)
      .setVisible(this.sipakDebugOn);

    const ai = new SipakTekongAI(
      aiRole,
      aiStart,
      this.collisionGrid,
      this.losGrid,
      this.patrolWaypoints,
      this.hidingNodes,
      TILE_SIZE
    );

    this.sipak = {
      active: true,
      playerRole,
      phase: 'COUNTDOWN',
      countdownSec: SIPAK_COUNTDOWN_SEC,
      timeLeftSec: SIPAK_DURATION_SEC,
      score: 0,
      ai,
      aiSprite,
      aiBubbleText,
      aiStateLabel,
      lastAiState: ai.getState(),
      aiTagAccumMs: 0,
      lastResult: null,
    };

    this.game.events.emit(
      'ui:toast',
      playerRole === 'HIDER'
        ? 'KAMU PENGUMPET! Lari & sembunyi sebelum 8 detik habis! [F2] Sensor AI'
        : 'KAMU PENCARI! Tunggu 8 detik, lalu kejar & tekan [E] untuk tag! [F2] Sensor AI',
      '#ffd84d'
    );
  }

  private updateSipakMatch(time: number, delta: number, playerSprinting: boolean): void {
    const match = this.sipak;
    if (!match || !match.active) return;

    const dtSec = delta / 1000;
    const aiBody = match.aiSprite.body as Phaser.Physics.Arcade.Body;
    match.ai.setPosition(match.aiSprite.x, match.aiSprite.y);

    if (match.phase === 'COUNTDOWN') {
      match.countdownSec -= dtSec;

      if (match.playerRole === 'SEEKER') {
        // Player is frozen at center while AI Hider runs to hide!
        const res = match.ai.update({
          targetPos: { x: this.player.x, y: this.player.y },
          targetSprinting: false,
          deltaMs: delta,
          nowMs: time,
        });
        match.lastResult = res;
        aiBody.setVelocity(res.vx, res.vy);
        if (Math.abs(res.vx) > 4) {
          match.aiSprite.setFlipX(res.vx < 0);
        }
      } else {
        // AI Seeker is frozen at center counting down while Player hides
        aiBody.setVelocity(0, 0);
      }

      match.aiSprite.setDepth(match.aiSprite.y);
      this.syncSipakDebugAndBubbles(match);

      if (match.countdownSec <= 0) {
        match.phase = 'ACTIVE';
        audioEngine.sfxAlert();
        this.game.events.emit(
          'ui:toast',
          match.playerRole === 'HIDER'
            ? 'WAKTU HABIS! Pencari mulai mencari—bertahan 60 detik!'
            : 'MULAI MENCARI! Temukan Pengumpet & tekan [E] saat dekat (<=28px)!',
          '#ffe082'
        );
      }

      this.game.events.emit('ui:sipak-hud', {
        active: true,
        role: match.playerRole,
        phase: 'COUNTDOWN',
        countdown: Math.max(0, match.countdownSec),
        aiState: match.ai.getState(),
        debugOn: this.sipakDebugOn,
      });
      this.promptBox.setVisible(false);
      return;
    }

    // ACTIVE PHASE
    match.timeLeftSec -= dtSec;

    const res = match.ai.update({
      targetPos: { x: this.player.x, y: this.player.y },
      targetSprinting: playerSprinting,
      deltaMs: delta,
      nowMs: time,
    });
    match.lastResult = res;

    // Sound cues on AI state transitions
    if (res.state !== match.lastAiState) {
      if (res.state === 'CHASE' || res.state === 'FLEE') {
        audioEngine.sfxAlert();
      } else if (res.state === 'INVESTIGATE') {
        audioEngine.sfxInvestigate();
      }
      match.lastAiState = res.state;
    }

    aiBody.setVelocity(res.vx, res.vy);
    if (Math.hypot(res.vx, res.vy) > 4) {
      const dir =
        Math.abs(res.vx) >= Math.abs(res.vy)
          ? res.vx < 0
            ? 'left'
            : 'right'
          : res.vy < 0
            ? 'up'
            : 'down';
      match.aiSprite.anims.play(`diki-walk-${dir}`, true);
    } else {
      match.aiSprite.anims.play('diki-idle', true);
    }
    match.aiSprite.setDepth(match.aiSprite.y);

    // Distance & Tag logic (<= 28px)
    const dist = Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      match.aiSprite.x,
      match.aiSprite.y
    );

    let hint = match.playerRole === 'HIDER' ? 'Sembunyi!' : 'Cari lawan!';

    if (match.playerRole === 'HIDER') {
      // Score: +10/s hidden, +20/s adrenaline bonus while chased!
      if (res.state === 'CHASE') {
        match.score += 20 * dtSec;
        hint = 'DIKEJAR! +20/s';
      } else if (!res.canSeeTarget) {
        match.score += 10 * dtSec;
        hint = 'Tersembunyi +10/s';
      }

      if (dist <= SIPAK_TAG_DIST) {
        match.aiTagAccumMs += delta;
        hint = 'AWAS KETANGKAP!';
        if (match.aiTagAccumMs >= AI_AUTO_TAG_MS) {
          this.finishSipakMatch(false, 'Tertangkap oleh Pencari!');
          return;
        }
      } else {
        match.aiTagAccumMs = 0;
      }

      this.promptBox.setVisible(false);
    } else {
      // Player is SEEKER
      if (dist <= SIPAK_TAG_DIST) {
        hint = 'TEKAN [E] TAG!';
        this.promptText.setText('[E] TAG PENGUMPET!');
        this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
        this.promptBox.setPosition(Math.round(match.aiSprite.x), Math.round(match.aiSprite.y - 54));
        this.promptBox.setVisible(true);
      } else {
        this.promptBox.setVisible(false);
      }

      if (Phaser.Input.Keyboard.JustDown(this.keyE) || Phaser.Input.Keyboard.JustDown(this.keySpace)) {
        this.tryPlayerSipakTag();
        if (!this.sipak?.active) return;
      }
    }

    // Time expiration check
    if (match.timeLeftSec <= 0) {
      if (match.playerRole === 'HIDER') {
        match.score += 200;
        this.finishSipakMatch(true, 'Berhasil bertahan 60 detik sebagai Pengumpet!');
      } else {
        this.finishSipakMatch(false, 'Waktu habis! Pengumpet berhasil lolos.');
      }
      return;
    }

    this.syncSipakDebugAndBubbles(match);

    this.game.events.emit('ui:sipak-hud', {
      active: true,
      role: match.playerRole,
      phase: 'ACTIVE',
      timeLeft: match.timeLeftSec,
      score: match.score,
      aiState: res.state,
      debugOn: this.sipakDebugOn,
      hint,
    });
  }

  private tryPlayerSipakTag(): void {
    const match = this.sipak;
    if (!match || !match.active || match.phase !== 'ACTIVE' || match.playerRole !== 'SEEKER') {
      return;
    }
    const dist = Phaser.Math.Distance.Between(
      this.player.x,
      this.player.y,
      match.aiSprite.x,
      match.aiSprite.y
    );
    if (dist <= SIPAK_TAG_DIST) {
      match.score = Math.round(300 + match.timeLeftSec * 10);
      this.finishSipakMatch(true, 'Berhasil menangkap Pengumpet!');
    }
  }

  private syncSipakDebugAndBubbles(match: SipakMatchState): void {
    const ax = match.aiSprite.x;
    const ay = match.aiSprite.y;
    const res = match.lastResult;

    // Alert bubble ('!' or '?')
    const bubble = res?.bubble ?? '';
    if (bubble) {
      match.aiBubbleText.setText(bubble);
      match.aiBubbleText.setColor(bubble === '!' ? '#ff5252' : '#ffeb3b');
      match.aiBubbleText.setPosition(Math.round(ax), Math.round(ay - 52));
      match.aiBubbleText.setVisible(true);
    } else {
      match.aiBubbleText.setVisible(false);
    }

    this.debugGraphics.clear();
    if (!this.sipakDebugOn) {
      match.aiStateLabel.setVisible(false);
      return;
    }

    const params = match.ai.getVisionParams();
    const facing = match.ai.getFacingRad();
    const halfFovRad = Phaser.Math.DegToRad(params.fovDeg / 2);

    // 1. Hearing Radius (90px)
    const heard = Boolean(res?.heardTarget);
    this.debugGraphics.lineStyle(1.5, heard ? 0xff9100 : 0x26c6da, heard ? 0.95 : 0.65);
    this.debugGraphics.strokeCircle(ax, ay, params.hearingRadius);
    if (heard) {
      this.debugGraphics.fillStyle(0xff9100, 0.12);
      this.debugGraphics.fillCircle(ax, ay, params.hearingRadius);
    }

    // 2. Raycasted Vision Cone (160px, 70deg)
    const seeing = Boolean(res?.canSeeTarget);
    const coneColor = seeing ? 0xff5252 : 0xffee58;
    const rays = 18;
    const polyPoints: Point[] = [{ x: ax, y: ay }];

    for (let i = 0; i <= rays; i++) {
      const a = facing - halfFovRad + (i / rays) * (halfFovRad * 2);
      const end = this.castDebugRay(ax, ay, a, params.range);
      polyPoints.push(end);
    }

    this.debugGraphics.fillStyle(coneColor, seeing ? 0.28 : 0.18);
    this.debugGraphics.beginPath();
    this.debugGraphics.moveTo(polyPoints[0].x, polyPoints[0].y);
    for (let i = 1; i < polyPoints.length; i++) {
      this.debugGraphics.lineTo(polyPoints[i].x, polyPoints[i].y);
    }
    this.debugGraphics.closePath();
    this.debugGraphics.fillPath();

    this.debugGraphics.lineStyle(1, coneColor, 0.85);
    this.debugGraphics.strokePath();

    // 3. A* Path Polyline
    const path = res?.path ?? match.ai.getCurrentPath();
    if (path.length > 0) {
      this.debugGraphics.lineStyle(1.5, 0x69f0ae, 0.9);
      this.debugGraphics.beginPath();
      this.debugGraphics.moveTo(ax, ay);
      for (const wp of path) {
        this.debugGraphics.lineTo(wp.x, wp.y);
      }
      this.debugGraphics.strokePath();

      this.debugGraphics.fillStyle(0x69f0ae, 0.95);
      for (const wp of path) {
        this.debugGraphics.fillCircle(wp.x, wp.y, 2.5);
      }
    }

    // 4. FSM State Label
    match.aiStateLabel.setText(`AI: ${match.ai.getState()}`);
    match.aiStateLabel.setPosition(ax, ay + 12);
    match.aiStateLabel.setVisible(true);
  }

  private castDebugRay(ox: number, oy: number, angle: number, maxDist: number): Point {
    const step = 8;
    let lastX = ox;
    let lastY = oy;
    for (let d = step; d <= maxDist; d += step) {
      const px = ox + Math.cos(angle) * d;
      const py = oy + Math.sin(angle) * d;
      if (!hasLineOfSight({ x: ox, y: oy }, { x: px, y: py }, this.losGrid, TILE_SIZE)) {
        return { x: lastX, y: lastY };
      }
      lastX = px;
      lastY = py;
    }
    return { x: lastX, y: lastY };
  }

  private finishSipakMatch(playerWon: boolean, reason: string): void {
    const match = this.sipak;
    if (!match) return;

    audioEngine.sfxTag();
    const finalScore = Math.round(match.score);
    gameState.recordSipakScore(finalScore);
    gameState.advanceMinutes(
      getActivityDurationMinutes('sipak_tekong'),
      getEffectiveClockCap(gameState)
    );

    let rewardRp = 0;
    if (playerWon) {
      rewardRp = 2000;
      gameState.addMoney(rewardRp);
      gameState.markActivityDone('sipak_tekong');
      audioEngine.sfxCoin();
    } else if (finalScore >= 100) {
      rewardRp = 500;
      gameState.addMoney(rewardRp);
    }

    this.cleanupSipakMatch(true);
    questState.recordActivityEvent(`Sipak Tekong selesai (skor ${finalScore}). ${reason}`);
    this.emitQuestAndSocialRewards({
      activityId: 'sipak_tekong',
      won: playerWon,
      summary: `Sipak Tekong selesai (skor ${finalScore}). ${reason}`,
    });

    const rewardLine = rewardRp > 0 ? ` Hadiah: +Rp ${rewardRp.toLocaleString('id-ID')}.` : '';
    const endLines = playerWon
      ? [
          { speaker: 'Diki', expression: 'surprised', text: `${reason} Skor akhir: ${finalScore}.${rewardLine}` },
          { speaker: 'Rizal', expression: 'confident', text: 'Alhamdulillah! Kerja sama kita lumayan rapi tadi.' },
          { speaker: 'Diki', expression: 'happy', text: 'Memang! Aku sudah bilang, kau bukan anak kota yang gampang kalah.' },
          { speaker: 'Rizal', expression: 'laugh', text: 'Lain kali kita main lagi. Tapi jangan sampai aku kalah telak.' },
          { speaker: 'Diki', expression: 'laugh', text: 'Siap! Tapi jangan salahkan aku kalau kalengnya roboh duluan lagi.' },
        ]
      : [
          { speaker: 'Diki', expression: 'sigh', text: `${reason} Skor akhir: ${finalScore}.${rewardLine}` },
          { speaker: 'Rizal', expression: 'sigh', text: 'Hampir saja, Diki. Lemparanku masih meleset dari kaleng.' },
          { speaker: 'Diki', expression: 'thinking', text: 'Tenang, Zal. Pegangan sendalmu kurang stabil, itu saja.' },
          { speaker: 'Rizal', expression: 'thinking', text: 'Besok aku latihan lagi sebelum main.' },
          { speaker: 'Diki', expression: 'happy', text: 'Bagus! Aku tunggu tantanganmu, jangan sampai lupa!' },
        ];
    this.game.events.emit('ui:dialog', {
      speaker: playerWon ? 'Menang Sipak Tekong!' : 'Sipak Tekong Selesai',
      npcId: 'diki',
      npcExpression: playerWon ? 'happy' : 'sigh',
      text: `${reason} Skor akhir: ${finalScore}.${rewardLine}`,
      lines: endLines,
    });
  }

  private cleanupSipakMatch(restoreVisuals: boolean): void {
    if (this.sipak) {
      this.sipak.active = false;
      this.sipak.aiSprite.destroy();
      this.sipak.aiBubbleText.destroy();
      this.sipak.aiStateLabel.destroy();
      this.sipak = null;
    }
    this.debugGraphics?.clear();
    this.game.events.emit('ui:sipak-hud', { active: false });

    if (restoreVisuals) {
      this.npcSipakSprite?.setVisible(true);
      const sipakNpc = this.npcVisuals.find((n) => n.interactableId === 'npc_sipak');
      if (sipakNpc && this.npcSipakSprite) {
        sipakNpc.ai.setPosition(this.npcSipakSprite.x, this.npcSipakSprite.y);
      }
      this.kalengSprite?.setTexture('kaleng-stack');
      this.promptBox?.setVisible(false);
    }
  }
}
