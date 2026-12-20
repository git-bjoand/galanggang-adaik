import * as EasyStarNS from 'easystarjs';
import { distanceBetween, type Vec2 } from './LineOfSight';
import type { TimeOfDay } from '../state/GameState';
import type { NpcId } from '../data/npcProfiles';
import { LANDMARKS, TILE_SIZE } from '../data/outdoorLayout';

export type NpcWanderState = 'IDLE' | 'WANDER' | 'GREET' | 'WAITING_PLAYER' | 'TALKING';
export type FacingDirection = 'down' | 'up' | 'left' | 'right';

export interface ActivityZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  anchor: Vec2;
}

export type NpcScheduleMap = Record<TimeOfDay, ActivityZone>;

export interface NpcWanderConfig {
  npcId: NpcId;
  startPos: Vec2;
  collisionGrid: number[][];
  tileSize?: number;
  walkSpeed?: number;
  schedule: NpcScheduleMap;
  rng?: () => number;
}

export interface NpcWanderInput {
  deltaMs: number;
  nowMs: number;
  timeOfDay: TimeOfDay;
  playerPos: Vec2;
  isTalkingToPlayer: boolean;
  paused?: boolean;
}

export interface NpcWanderUpdate {
  x: number;
  y: number;
  vx: number;
  vy: number;
  moving: boolean;
  facing: FacingDirection;
  facingRad: number;
  state: NpcWanderState;
  activeZoneId: string;
}

export interface NpcGreetingPack {
  greetings: readonly string[];
  replied: readonly string[];
  ignored: readonly string[];
}

interface EasyStarInstance extends EasyStarNS.js {
  enableSync?: () => void;
}

interface TileCoord {
  tx: number;
  ty: number;
}

const IDLE_MIN_MS = 2500;
const IDLE_MAX_MS = 5500;
const GLANCE_MIN_MS = 1400;
const GLANCE_MAX_MS = 2800;
const NODE_REACH_DIST = 1;
const FINAL_REACH_DIST = 10;
const STUCK_NODE_TIMEOUT_MS = 6000;

/**
 * Verified walkable outdoor activity zones (every zone contains 18–130
 * 4-connected BFS-reachable walkable tiles with 0 unreachable pockets).
 */
export const OUTDOOR_ACTIVITY_ZONES: Readonly<Record<string, ActivityZone>> = {
  rumahGadang: {
    id: 'rumahGadang',
    x: 450,
    y: 245,
    w: 175,
    h: 95,
    anchor: { x: LANDMARKS.npcTari.x, y: LANDMARKS.npcTari.y },
  },
  rumah4: {
    id: 'rumah4',
    x: 745,
    y: 195,
    w: 115,
    h: 75,
    anchor: { x: LANDMARKS.npcUdaHendra.x, y: LANDMARKS.npcUdaHendra.y },
  },
  surau: {
    id: 'surau',
    x: 115,
    y: 245,
    w: 145,
    h: 90,
    anchor: { x: LANDMARKS.npcSilek.x, y: LANDMARKS.npcSilek.y },
  },
  kebunSurau: {
    id: 'kebunSurau',
    x: 180,
    y: 260,
    w: 120,
    h: 90,
    anchor: { x: 240, y: 304 },
  },
  rumah1: {
    id: 'rumah1',
    x: 230,
    y: 450,
    w: 110,
    h: 95,
    anchor: { x: LANDMARKS.npcIntan.x, y: LANDMARKS.npcIntan.y },
  },
  sawah: {
    id: 'sawah',
    x: 235,
    y: 610,
    w: 120,
    h: 85,
    anchor: { x: LANDMARKS.npcPacu.x, y: LANDMARKS.npcPacu.y },
  },
  rumah2: {
    id: 'rumah2',
    x: 260,
    y: 600,
    w: 120,
    h: 95,
    anchor: { x: LANDMARKS.npcPacu.x, y: LANDMARKS.npcPacu.y },
  },
  lapangan: {
    id: 'lapangan',
    x: 440,
    y: 420,
    w: 220,
    h: 130,
    anchor: { x: LANDMARKS.npcSipak.x, y: LANDMARKS.npcSipak.y },
  },
  lapanganEast: {
    id: 'lapanganEast',
    x: 540,
    y: 420,
    w: 145,
    h: 125,
    anchor: { x: LANDMARKS.npcLandik.x, y: LANDMARKS.npcLandik.y },
  },
  lapau: {
    id: 'lapau',
    x: 660,
    y: 745,
    w: 170,
    h: 65,
    anchor: { x: 776, y: 784 },
  },
  rumah5: {
    id: 'rumah5',
    x: 785,
    y: 360,
    w: 105,
    h: 75,
    anchor: { x: LANDMARKS.npcNiniakNur.x, y: LANDMARKS.npcNiniakNur.y },
  },
  rangkiang: {
    id: 'rangkiang',
    x: 815,
    y: 355,
    w: 115,
    h: 80,
    anchor: { x: LANDMARKS.rangkiangInteract.x, y: LANDMARKS.rangkiangInteract.y },
  },
  gapura: {
    id: 'gapura',
    x: 800,
    y: 560,
    w: 135,
    h: 70,
    anchor: { x: LANDMARKS.npcNadya.x, y: LANDMARKS.npcNadya.y },
  },
  plazaNorth: {
    id: 'plazaNorth',
    x: 470,
    y: 340,
    w: 220,
    h: 110,
    anchor: { x: 560, y: 390 },
  },
  plazaSouth: {
    id: 'plazaSouth',
    x: 540,
    y: 540,
    w: 170,
    h: 100,
    anchor: { x: 620, y: 590 },
  },
};

export const OUTDOOR_NPC_SCHEDULES: Readonly<Record<NpcId, NpcScheduleMap>> = {
  uni_rahmi: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SORE: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah4,
  },
  rehan: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah2,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapanganEast,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapanganEast,
    MALAM: OUTDOOR_ACTIVITY_ZONES.surau,
  },
  mak_darman: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.sawah,
    SIANG: OUTDOOR_ACTIVITY_ZONES.sawah,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah2,
  },
  diki: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah1,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapangan,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapangan,
    MALAM: OUTDOOR_ACTIVITY_ZONES.surau,
  },
  mak_sati: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.surau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.kebunSurau,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.surau,
  },
  intan: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah1,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapau,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapangan,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah1,
  },
  uda_hendra: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah4,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapau,
    SORE: OUTDOOR_ACTIVITY_ZONES.plazaNorth,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah4,
  },
  niniak_nur: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah5,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumah5,
    SORE: OUTDOOR_ACTIVITY_ZONES.rangkiang,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah5,
  },
  nadya: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.gapura,
    SIANG: OUTDOOR_ACTIVITY_ZONES.plazaNorth,
    SORE: OUTDOOR_ACTIVITY_ZONES.plazaSouth,
    MALAM: OUTDOOR_ACTIVITY_ZONES.gapura,
  },
  datuak_rajo_mudo: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
  },
  anduang_ros: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SORE: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
  },
  aulia: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.rumah5,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SORE: OUTDOOR_ACTIVITY_ZONES.rangkiang,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah5,
  },
  farel: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.surau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapau,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapangan,
    MALAM: OUTDOOR_ACTIVITY_ZONES.surau,
  },
  bagas: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.surau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.kebunSurau,
    SORE: OUTDOOR_ACTIVITY_ZONES.surau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.surau,
  },
  tek_yanti: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.lapau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapau,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.lapau,
  },
  nisa: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.lapau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    SORE: OUTDOOR_ACTIVITY_ZONES.rumahGadang,
    MALAM: OUTDOOR_ACTIVITY_ZONES.lapau,
  },
  uni_fitri: {
    PAGI: OUTDOOR_ACTIVITY_ZONES.lapau,
    SIANG: OUTDOOR_ACTIVITY_ZONES.lapau,
    SORE: OUTDOOR_ACTIVITY_ZONES.lapau,
    MALAM: OUTDOOR_ACTIVITY_ZONES.rumah1,
  },
};

export const OUTDOOR_NPC_SPEEDS: Readonly<Record<NpcId, number>> = {
  uni_rahmi: 43,
  rehan: 47,
  mak_darman: 39,
  diki: 48,
  mak_sati: 38,
  intan: 45,
  uda_hendra: 42,
  niniak_nur: 38,
  nadya: 44,
  datuak_rajo_mudo: 34,
  anduang_ros: 33,
  aulia: 42,
  farel: 46,
  bagas: 41,
  tek_yanti: 36,
  nisa: 43,
  uni_fitri: 40,
};

const NPC_GREETING_PACKS: Readonly<Record<NpcId, NpcGreetingPack>> = {
  datuak_rajo_mudo: {
    greetings: ['Assalamualaikum, Ijal!', 'Ijal, ka ma langkah hari ko?', 'Oi Buyuang Ijal!'],
    replied: ['Waalaikumussalam, rancak budi pekertimu!', 'Bagus, Nak. Jaga adab selalu.'],
    ignored: ['Indak baso-basi! Sumbang bana!', 'Hmph, mamak menyapa kok lewat saja!'],
  },
  anduang_ros: {
    greetings: ['Ijal, lah makan kau?', 'Oi cucu Anduang, ka ma?', 'Eh Ijal, jan jauh-jauh!'],
    replied: ['Hehe, pintar cucu Anduang!', 'Alhamdulillah, hati-hati di jalan, Nak!'],
    ignored: ['Ondeh... sombong kali sama Anduang!', 'Indak baso-basi anak ko!'],
  },
  mak_sati: {
    greetings: ['Rizal. Jan kendor kuda-kuda.', 'Assalamualaikum, Zal.', 'Ka ma kau, Buyuang?'],
    replied: ['Hmm. Sopan. Bagus.', 'Waalaikumussalam. Teruskan disiplinmu.'],
    ignored: ['Indak tau di adat! Sumbang!', 'Hmph! Lewat depan tetua tak menyapa!'],
  },
  mak_darman: {
    greetings: ['Hoi Rizal! Lah ka sawah?', 'Zal, sehat badan hari ko?', 'Buyuang Rizal, ka ma?'],
    replied: ['Bagus, Nak! Anak laki-laki harus ramah!', 'Alhamdulillah, semangat terus, Zal!'],
    ignored: ['Indak baso-basi anak ko!', 'Heh! Tetua menyapa kok dicuekin!'],
  },
  niniak_nur: {
    greetings: ['Assalamualaikum, Nak Rizal.', 'Eh Nak, ka ma berjalan?', 'Rizal, sehat-sehat selalu ya?'],
    replied: ['Alhamdulillah, santun benar cucu ini.', 'Bagus, Nak. Hati-hati berjalan ya.'],
    ignored: ['Astaghfirullah... indak baso-basi!', 'Sumbang bana lewat tanpa menyapa tetua!'],
  },
  tek_yanti: {
    greetings: ['Eh Zal, mau jajan ke Lapau?', 'Masuaklah, Zal!', 'Oi Zal, ka ma?'],
    replied: ['Nah gitu dong, sopan!', 'Sip, mampir Lapau kalau lapar ya, Zal!'],
    ignored: ['Indak baso-basi anak kota ko!', 'Sombong bana ditanya malah lewat!'],
  },
  uni_rahmi: {
    greetings: ['Ijal, ka ma? Jan lupo latihan!', 'Oi Ijal! Rancak langkah hari ko?', 'Eh Ijal! Lah makan?'],
    replied: ['Nah, baitu! Rancak, Ijal!', 'Alhamdulillah, semangat terus ya, Zal!'],
    ignored: ['Ijal? Kok lewat gitu aja...', 'Dih, sombong bana kini!'],
  },
  rehan: {
    greetings: ['Oi Zal! Ka ma ang?', 'Zal! Jadi main Sipak Tekong?', 'Woi Rizal! Sini bentar!'],
    replied: ['Mantap, Zal! Nanti kita gas!', 'Haha, siap bro!'],
    ignored: ['Woi, dicuekin! Sombong kali...', 'Parah lu, Zal!'],
  },
  diki: {
    greetings: ['Bang Rizal! Liat layanganku dong!', 'Bang Rizal! Mau ke mana, Bang?', 'Wih, Bang Rizal lewat!'],
    replied: ['Asik! Bang Rizal emang paling keren!', 'Hehe, makasih udah nyapa, Bang!'],
    ignored: ['Yah, Bang Rizal gak denger ya...', 'Kok dicuekin sih, Bang...'],
  },
  intan: {
    greetings: ['Eh, Bang Rizal! Mau ke mana?', 'Uda Rizal! Tumben lewat sini!', 'Bang Rizal! Lagi santai ya?'],
    replied: ['Hehe, iya Bang! Hati-hati di jalan!', 'Ih, makasih udah nyapa, Bang!'],
    ignored: ['Ish, sombong banget sih Bang Rizal!', 'Kok lewat aja... hmmp!'],
  },
  uda_hendra: {
    greetings: ['Oi Zal! Gimana kabar hari ini?', 'Eh Rizal, santai dulu, Zal!', 'Zal, mau ke Lapau juga?'],
    replied: ['Sip, Zal! Nikmati suasana kampung.', 'Mantap, semangat terus ya, Zal!'],
    ignored: ['Waduh, lagi buru-buru amat, Zal?', 'Sombong kali anak kota nih...'],
  },
  nadya: {
    greetings: ['Eh Zal! Gabut juga ya?', 'Oi Zal! Nemu sinyal gak?', 'Zal! Tumben ketemu di jalan!'],
    replied: ['Haha, asik! Kapan-kapan ngobrol lagi!', 'Sip, jangan lupa mampir, Zal!'],
    ignored: ['Dih, sombong banget sih lo, Zal!', 'Woi, pura-pura gak liat nih?!'],
  },
  farel: {
    greetings: ['Woi Zal! Santai dulu, Bro!', 'Oi anak baru, ka ma?', 'Zal! Ada gosip hangat?'],
    replied: ['Gitu dong, kompak!', 'Haha, gas terus, Zal!'],
    ignored: ['Woi, sombong amat sekarang!', 'Dih, dicuekin nih?'],
  },
  bagas: {
    greetings: ['Eh Bang Rizal... sinyal nol nih.', 'Bang Rizal, mau ke mana?', 'Bang, liat warga lewat?'],
    replied: ['Oke, Bang. Hati-hati.', 'Sip, Bang Rizal.'],
    ignored: ['...oke, dicuekin.', 'Halah, lewat aja...'],
  },
  nisa: {
    greetings: ['Eh Rizal, mau ke Lapau?', 'Rizal, ka ma hari ko?', 'Eh Zal, hati-hati di jalan ya!'],
    replied: ['Hehe, iya Rizal! Semangat ya!', 'Makasih udah nyapa, Zal!'],
    ignored: ['Oh... lagi buru-buru ya, Zal?', 'Sombong kali lewat aja...'],
  },
  aulia: {
    greetings: ['Oh, Anak Baru. Ka ma kau?', 'Zal, sudah hafal sejarah nagari?', 'Eh Buyuang, tumben lewat!'],
    replied: ['Lumayan, sopan juga ternyata.', 'Sip, jangan lupa mampir galeri, Zal.'],
    ignored: ['Hmph, sombong juga anak baru ini.', 'Lewat begitu saja? Kurang baso-basi.'],
  },
  uni_fitri: {
    greetings: ['Eh Rizal! Sini bentar, ada kabar!', 'Oi Zal, ka ma buru-buru?', 'Rizal! Udah kenalan sama warga?'],
    replied: ['Nah gitu dong, ramah!', 'Hehe, nanti mampir ke Lapau ya, Zal!'],
    ignored: ['Eh sombong kali sekarang!', 'Waduh, Uni dicuekin nih!'],
  },
};

export function getNpcGreetingPack(npcId: NpcId): NpcGreetingPack {
  return NPC_GREETING_PACKS[npcId];
}

export function facingRadToCardinal(rad: number): FacingDirection {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  if (Math.abs(cos) >= Math.abs(sin)) {
    return cos < 0 ? 'left' : 'right';
  }
  return sin < 0 ? 'up' : 'down';
}

export function cardinalToRad(dir: FacingDirection): number {
  switch (dir) {
    case 'right':
      return 0;
    case 'down':
      return Math.PI / 2;
    case 'left':
      return Math.PI;
    case 'up':
      return -Math.PI / 2;
  }
}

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

const reachabilityCache = new WeakMap<number[][], Set<string>>();

function getReachableTileSet(collisionGrid: number[][], seedTile: TileCoord): Set<string> {
  const cached = reachabilityCache.get(collisionGrid);
  if (cached && cached.has(`${seedTile.tx},${seedTile.ty}`)) {
    return cached;
  }

  const rows = collisionGrid.length;
  const cols = collisionGrid[0]?.length ?? 0;
  const visited = new Set<string>();
  if (
    seedTile.ty < 0 ||
    seedTile.ty >= rows ||
    seedTile.tx < 0 ||
    seedTile.tx >= cols ||
    collisionGrid[seedTile.ty][seedTile.tx] !== 0
  ) {
    return visited;
  }

  const queue: TileCoord[] = [seedTile];
  visited.add(`${seedTile.tx},${seedTile.ty}`);

  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [dx, dy] of dirs) {
      const nx = cur.tx + dx;
      const ny = cur.ty + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      if (collisionGrid[ny][nx] !== 0) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({ tx: nx, ty: ny });
    }
  }

  if (!cached || visited.size > cached.size) {
    reachabilityCache.set(collisionGrid, visited);
  }
  return visited;
}

export class NpcWanderAI {
  public readonly npcId: NpcId;
  private readonly collisionGrid: number[][];
  private readonly tileSize: number;
  private readonly rows: number;
  private readonly cols: number;
  private readonly walkSpeed: number;
  private readonly schedule: NpcScheduleMap;
  private readonly rng: () => number;
  private readonly easystar: EasyStarInstance;
  private readonly reachableTiles: Set<string>;
  private readonly zoneTilesCache = new Map<string, TileCoord[]>();

  private pos: Vec2;
  private state: NpcWanderState = 'IDLE';
  private facing: FacingDirection = 'down';
  private facingRad: number = Math.PI / 2;

  private currentPath: Vec2[] = [];
  private idleTimerMs: number;
  private glanceTimerMs: number;
  private nodeStuckMs = 0;
  private lastZoneId = '';
  private meetupTarget: Vec2 | null = null;
  private wasTalking = false;

  constructor(config: NpcWanderConfig) {
    this.npcId = config.npcId;
    this.collisionGrid = config.collisionGrid;
    this.tileSize = config.tileSize ?? TILE_SIZE;
    this.rows = config.collisionGrid.length;
    this.cols = config.collisionGrid[0]?.length ?? 0;
    this.walkSpeed = config.walkSpeed ?? OUTDOOR_NPC_SPEEDS[config.npcId] ?? 42;
    this.schedule = config.schedule;
    this.rng = config.rng ?? Math.random;

    const startTile = this.findNearestWalkableTile(
      Math.floor(config.startPos.x / this.tileSize),
      Math.floor(config.startPos.y / this.tileSize)
    );
    this.pos = { x: config.startPos.x, y: config.startPos.y };
    this.reachableTiles = startTile
      ? getReachableTileSet(this.collisionGrid, startTile)
      : new Set<string>();

    this.easystar = createEasyStar();
    this.easystar.setGrid(this.collisionGrid);
    this.easystar.setAcceptableTiles([0]);
    this.easystar.enableDiagonals();
    this.easystar.disableCornerCutting();
    this.easystar.setIterationsPerCalculation(1200);
    this.easystar.enableSync?.();

    // Stagger initial idle duration so villagers begin moving organically
    this.idleTimerMs = 1200 + this.rng() * 3200;
    this.glanceTimerMs = this.randomRange(GLANCE_MIN_MS, GLANCE_MAX_MS);
  }

  public getPosition(): Vec2 {
    return { x: this.pos.x, y: this.pos.y };
  }

  public setPosition(x: number, y: number): void {
    this.pos.x = x;
    this.pos.y = y;
    this.currentPath = [];
    this.nodeStuckMs = 0;
  }

  public getState(): NpcWanderState {
    return this.state;
  }

  public getFacing(): FacingDirection {
    return this.facing;
  }

  public getFacingRad(): number {
    return this.facingRad;
  }

  public getActiveZone(timeOfDay: TimeOfDay): ActivityZone {
    return this.schedule[timeOfDay] ?? this.schedule.PAGI;
  }

  public enterGreet(playerPos: Vec2): void {
    this.state = 'GREET';
    this.currentPath = [];
    this.nodeStuckMs = 0;
    this.facePoint(playerPos);
  }

  public exitGreet(): void {
    if (this.state !== 'GREET') return;
    if (this.meetupTarget) {
      this.state = 'WAITING_PLAYER';
      this.currentPath = this.computePath(this.pos, this.meetupTarget);
    } else {
      this.enterIdle(this.randomRange(1600, 3200));
    }
  }

  public setMeetupTarget(target: Vec2 | null): void {
    if (!target) {
      this.meetupTarget = null;
      if (this.state === 'WAITING_PLAYER') {
        this.enterIdle();
      }
      return;
    }
    this.meetupTarget = { x: target.x, y: target.y };
    if (this.state !== 'TALKING' && this.state !== 'GREET') {
      this.state = 'WAITING_PLAYER';
      this.currentPath = this.computePath(this.pos, this.meetupTarget);
      this.nodeStuckMs = 0;
    }
  }

  public update(input: NpcWanderInput): NpcWanderUpdate {
    const dtMs = Math.min(100, Math.max(0, input.deltaMs));
    const zone = this.getActiveZone(input.timeOfDay);

    if (input.paused) {
      return this.snapshot(0, 0, false, zone.id);
    }

    // 1. TALKING always takes priority when Rizal is conversing with THIS NPC
    if (input.isTalkingToPlayer) {
      this.state = 'TALKING';
      this.wasTalking = true;
      this.currentPath = [];
      this.nodeStuckMs = 0;
      this.facePoint(input.playerPos);
      return this.snapshot(0, 0, false, zone.id);
    }

    if (this.wasTalking) {
      this.wasTalking = false;
      if (this.meetupTarget) {
        this.state = 'WAITING_PLAYER';
        this.currentPath = this.computePath(this.pos, this.meetupTarget);
      } else {
        this.enterIdle(this.randomRange(IDLE_MIN_MS, IDLE_MAX_MS));
      }
    }

    // 2. GREET holds position and tracks Rizal with facing
    if (this.state === 'GREET') {
      this.facePoint(input.playerPos);
      return this.snapshot(0, 0, false, zone.id);
    }

    // 3. WAITING_PLAYER overrides routine for scheduled meetups
    if (this.meetupTarget) {
      this.state = 'WAITING_PLAYER';
      const dist = distanceBetween(this.pos, this.meetupTarget);
      if (dist <= FINAL_REACH_DIST) {
        this.currentPath = [];
        if (distanceBetween(this.pos, input.playerPos) <= 160) {
          this.facePoint(input.playerPos);
        } else {
          this.tickIdleGlance(dtMs);
        }
        return this.snapshot(0, 0, false, zone.id);
      }
      if (this.currentPath.length === 0) {
        this.currentPath = this.computePath(this.pos, this.meetupTarget);
      }
      const step = this.stepAlongPath(dtMs);
      return this.snapshot(step.vx, step.vy, step.moving, zone.id);
    }

    // Detect time-of-day zone transitions and nudge NPC toward new zone promptly
    if (this.lastZoneId && this.lastZoneId !== zone.id) {
      this.lastZoneId = zone.id;
      if (!this.isInsideZone(this.pos, zone)) {
        if (this.state === 'IDLE') {
          this.idleTimerMs = Math.min(this.idleTimerMs, 600);
        } else if (this.state === 'WANDER') {
          this.startWanderInZone(zone);
        }
      }
    } else if (!this.lastZoneId) {
      this.lastZoneId = zone.id;
    }

    // 4. Normal IDLE <-> WANDER loop inside the active time-of-day zone
    if (this.state === 'IDLE') {
      this.idleTimerMs -= dtMs;
      this.tickIdleGlance(dtMs);

      if (this.idleTimerMs <= 0) {
        const started = this.startWanderInZone(zone);
        if (!started) {
          this.enterIdle(this.randomRange(1800, 3000));
        }
      }
      return this.snapshot(0, 0, false, zone.id);
    }

    // WANDER
    if (this.currentPath.length === 0) {
      this.enterIdle();
      return this.snapshot(0, 0, false, zone.id);
    }

    const step = this.stepAlongPath(dtMs);
    if (!step.moving && this.currentPath.length === 0) {
      this.enterIdle();
    }
    return this.snapshot(step.vx, step.vy, step.moving, zone.id);
  }

  private snapshot(vx: number, vy: number, moving: boolean, activeZoneId: string): NpcWanderUpdate {
    return {
      x: this.pos.x,
      y: this.pos.y,
      vx,
      vy,
      moving,
      facing: this.facing,
      facingRad: this.facingRad,
      state: this.state,
      activeZoneId,
    };
  }

  private enterIdle(durationMs?: number): void {
    this.state = 'IDLE';
    this.currentPath = [];
    this.nodeStuckMs = 0;
    this.idleTimerMs = durationMs ?? this.randomRange(IDLE_MIN_MS, IDLE_MAX_MS);
    this.glanceTimerMs = this.randomRange(GLANCE_MIN_MS, GLANCE_MAX_MS);
  }

  private tickIdleGlance(dtMs: number): void {
    this.glanceTimerMs -= dtMs;
    if (this.glanceTimerMs > 0) return;
    this.glanceTimerMs = this.randomRange(GLANCE_MIN_MS, GLANCE_MAX_MS);
    if (this.rng() < 0.55) {
      const dirs: FacingDirection[] = ['down', 'down', 'left', 'right', 'up'];
      const chosen = dirs[Math.floor(this.rng() * dirs.length)] ?? 'down';
      this.facing = chosen;
      this.facingRad = cardinalToRad(chosen);
    }
  }

  private facePoint(target: Vec2): void {
    const dx = target.x - this.pos.x;
    const dy = target.y - this.pos.y;
    if (Math.hypot(dx, dy) < 1) return;
    this.facingRad = Math.atan2(dy, dx);
    this.facing = facingRadToCardinal(this.facingRad);
  }

  private isInsideZone(p: Vec2, zone: ActivityZone): boolean {
    return (
      p.x >= zone.x &&
      p.x <= zone.x + zone.w &&
      p.y >= zone.y &&
      p.y <= zone.y + zone.h
    );
  }

  private startWanderInZone(zone: ActivityZone): boolean {
    const tiles = this.getWalkableTilesForZone(zone);
    if (tiles.length === 0) {
      const pathToAnchor = this.computePath(this.pos, zone.anchor);
      if (pathToAnchor.length > 0) {
        this.state = 'WANDER';
        this.currentPath = pathToAnchor;
        this.nodeStuckMs = 0;
        return true;
      }
      return false;
    }

    const curTx = Math.floor(this.pos.x / this.tileSize);
    const curTy = Math.floor(this.pos.y / this.tileSize);

    let chosenTile: TileCoord | null = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = tiles[Math.floor(this.rng() * tiles.length)];
      if (!candidate) continue;
      const manhattan = Math.abs(candidate.tx - curTx) + Math.abs(candidate.ty - curTy);
      if (manhattan >= 2 || tiles.length <= 4) {
        chosenTile = candidate;
        break;
      }
      chosenTile = candidate;
    }

    const dest: Vec2 = chosenTile
      ? {
          x: (chosenTile.tx + 0.5) * this.tileSize,
          y: (chosenTile.ty + 0.5) * this.tileSize,
        }
      : zone.anchor;

    let path = this.computePath(this.pos, dest);
    if (path.length === 0) {
      path = this.computePath(this.pos, zone.anchor);
    }
    if (path.length === 0) {
      return false;
    }

    this.state = 'WANDER';
    this.currentPath = path;
    this.nodeStuckMs = 0;
    return true;
  }

  private stepAlongPath(dtMs: number): { vx: number; vy: number; moving: boolean } {
    if (this.currentPath.length === 0 || dtMs <= 0) {
      return { vx: 0, vy: 0, moving: false };
    }

    this.nodeStuckMs += dtMs;
    if (this.nodeStuckMs > STUCK_NODE_TIMEOUT_MS) {
      this.currentPath = [];
      this.nodeStuckMs = 0;
      return { vx: 0, vy: 0, moving: false };
    }

    while (this.currentPath.length > 0) {
      const next = this.currentPath[0];
      const dist = distanceBetween(this.pos, next);
      const threshold = this.currentPath.length === 1 ? FINAL_REACH_DIST : NODE_REACH_DIST;
      if (dist <= threshold) {
        this.currentPath.shift();
        this.nodeStuckMs = 0;
      } else {
        const dtSec = dtMs / 1000;
        const maxStep = this.walkSpeed * dtSec;
        const dx = next.x - this.pos.x;
        const dy = next.y - this.pos.y;
        const ux = dx / dist;
        const uy = dy / dist;
        const stepLen = Math.min(maxStep, dist);

        this.pos.x += ux * stepLen;
        this.pos.y += uy * stepLen;

        const vx = ux * this.walkSpeed;
        const vy = uy * this.walkSpeed;
        this.facingRad = Math.atan2(vy, vx);
        this.facing = facingRadToCardinal(this.facingRad);
        return { vx, vy, moving: true };
      }
    }

    return { vx: 0, vy: 0, moving: false };
  }

  private getWalkableTilesForZone(zone: ActivityZone): TileCoord[] {
    const cached = this.zoneTilesCache.get(zone.id);
    if (cached) return cached;

    const tx0 = Math.max(0, Math.floor(zone.x / this.tileSize));
    const tx1 = Math.min(this.cols - 1, Math.floor((zone.x + zone.w) / this.tileSize));
    const ty0 = Math.max(0, Math.floor(zone.y / this.tileSize));
    const ty1 = Math.min(this.rows - 1, Math.floor((zone.y + zone.h) / this.tileSize));

    const walkable: TileCoord[] = [];
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (this.collisionGrid[ty]?.[tx] !== 0) continue;
        if (this.reachableTiles.size > 0 && !this.reachableTiles.has(`${tx},${ty}`)) {
          continue;
        }
        walkable.push({ tx, ty });
      }
    }

    this.zoneTilesCache.set(zone.id, walkable);
    return walkable;
  }

  private computePath(from: Vec2, to: Vec2): Vec2[] {
    if (this.rows === 0 || this.cols === 0) return [{ x: to.x, y: to.y }];

    const startTile = this.findNearestWalkableTile(
      Math.floor(from.x / this.tileSize),
      Math.floor(from.y / this.tileSize)
    );
    const endTile = this.findNearestWalkableTile(
      Math.floor(to.x / this.tileSize),
      Math.floor(to.y / this.tileSize)
    );

    if (!startTile || !endTile) return [];
    if (startTile.tx === endTile.tx && startTile.ty === endTile.ty) {
      return [];
    }

    let resolved = false;
    let rawPath: EasyStarNS.Point[] | null = null;

    this.easystar.findPath(
      startTile.tx,
      startTile.ty,
      endTile.tx,
      endTile.ty,
      (path) => {
        resolved = true;
        rawPath = path;
      }
    );

    for (let i = 0; i < 16 && !resolved; i++) {
      this.easystar.calculate();
    }

    const found = rawPath as EasyStarNS.Point[] | null;
    if (!found || found.length <= 1) {
      return [];
    }

    const worldPath: Vec2[] = [];
    for (let i = 1; i < found.length; i++) {
      worldPath.push({
        x: (found[i].x + 0.5) * this.tileSize,
        y: (found[i].y + 0.5) * this.tileSize,
      });
    }
    return worldPath;
  }

  private findNearestWalkableTile(tx: number, ty: number): TileCoord | null {
    const clampedX = Math.max(0, Math.min(this.cols - 1, tx));
    const clampedY = Math.max(0, Math.min(this.rows - 1, ty));

    if (this.collisionGrid[clampedY]?.[clampedX] === 0) {
      return { tx: clampedX, ty: clampedY };
    }

    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = clampedX + dx;
          const ny = clampedY + dy;
          if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) continue;
          if (this.collisionGrid[ny][nx] === 0) {
            return { tx: nx, ty: ny };
          }
        }
      }
    }

    return null;
  }

  private randomRange(min: number, max: number): number {
    return min + this.rng() * (max - min);
  }
}
