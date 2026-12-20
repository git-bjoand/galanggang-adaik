import Phaser from 'phaser';
import { gameState } from '../state/GameState';
import { LANDMARKS } from '../data/outdoorLayout';
import { audioEngine } from '../audio/AudioEngine';
import { DIALOGUES } from '../data/dialogues';
import type { CharacterId } from '../data/characters';
import { canSleepAtSurau } from '../data/timeRules';
import { getCaritoForDay } from '../data/caritoSubuh';
import { DayAtmosphereOverlay } from '../ui/DayAtmosphereOverlay';
import { getNpcLocation } from '../data/npcSchedules';
import { questState } from '../state/QuestState';
import { hasKnownIdentity } from '../state/SocialState';
import type { NpcId } from '../data/npcProfiles';
import type { PaddyState } from '../state/GameState';

interface SurauHotspot {
  id: 'sleep' | 'kitab' | 'silek_info' | 'exit' | 'npc';
  label: string;
  getLabel?: () => string;
  x: number;
  y: number;
  radius: number;
  promptY?: number;
  npcId?: CharacterId;
  npcName?: string;
  dialogueKey?: string;
}

interface IndoorNpcVisual {
  id: CharacterId;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  x: number;
  y: number;
}

interface SurauInitData {
  wakeReason?: 'midnight_passout';
}

// Proportional to cropped interior-surau.png (800x702, aspect 1.1396)
// Fits cleanly inside the HUD safe band (screenY 48..308, screenX 172..468)
const ROOM_W = 296;
const ROOM_H = 260;
const WALK_SPEED = 92;
const SPRINT_SPEED = 136;

const nx = (pct: number): number => Math.round(ROOM_W * pct);
const ny = (pct: number): number => Math.round(ROOM_H * pct);

export class SurauScene extends Phaser.Scene {
  private player!: Phaser.Physics.Arcade.Sprite;
  private facing: 'down' | 'up' | 'left' | 'right' = 'up';
  private walls!: Phaser.Physics.Arcade.StaticGroup;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyShift!: Phaser.Input.Keyboard.Key;
  private keyE!: Phaser.Input.Keyboard.Key;
  private keySpace!: Phaser.Input.Keyboard.Key;

  private hotspots: SurauHotspot[] = [];
  private nearestHotspot: SurauHotspot | null = null;
  private npcs: IndoorNpcVisual[] = [];
  private promptBox!: Phaser.GameObjects.Container;
  private promptBg!: Phaser.GameObjects.Rectangle;
  private promptText!: Phaser.GameObjects.Text;

  private busy = false;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private cutsceneActive = false;
  private cutsceneFinishing = false;
  private cutsceneFromPassout = false;
  private cutscenePrevPaddy: PaddyState = 'IDLE';
  private cutsceneActors: Phaser.GameObjects.GameObject[] = [];
  private cutsceneUiObjects: Phaser.GameObjects.GameObject[] = [];
  private cutsceneTimers: Phaser.Time.TimerEvent[] = [];
  private cutsceneTweens: Phaser.Tweens.Tween[] = [];
  private darkOverlay: Phaser.GameObjects.Rectangle | null = null;
  private atmosphereOverlay: Phaser.GameObjects.Rectangle | null = null;
  private topEyelid: Phaser.GameObjects.Container | null = null;
  private bottomEyelid: Phaser.GameObjects.Container | null = null;
  private cutsceneCaption: Phaser.GameObjects.Text | null = null;
  private wakeReason?: 'midnight_passout';

  constructor() {
    super({ key: 'SurauScene' });
  }

  init(data?: SurauInitData): void {
    this.wakeReason = data?.wakeReason;
    // Clear Phaser's cached scene start data so subsequent normal entries to SurauScene
    // never replay a stale `midnight_passout` wakeReason.
    this.sys.settings.data = {};
  }

  create(): void {
    this.busy = false;
    this.cutsceneActive = false;
    this.cutsceneFinishing = false;
    this.cutsceneActors = [];
    this.cutsceneUiObjects = [];
    this.cutsceneTimers = [];
    this.cutsceneTweens = [];
    this.darkOverlay = null;
    this.atmosphereOverlay = null;
    this.topEyelid = null;
    this.bottomEyelid = null;
    this.cutsceneCaption = null;
    this.hotspots = [];
    this.nearestHotspot = null;
    this.npcs = [];

    gameState.setLocation('Surau');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.cameras.main.setBackgroundColor('#0f0b09');
    this.cameras.main.setZoom(2).centerOn(ROOM_W / 2, ROOM_H / 2 + 2);
    if (this.wakeReason !== 'midnight_passout') {
      this.cameras.main.fadeIn(300, 12, 9, 8);
    }

    this.physics.world.setBounds(nx(0.03), ny(0.31), nx(0.94), ny(0.435));
    this.walls = this.physics.add.staticGroup();

    this.buildInteriorMapAndColliders();
    this.buildHotspots();
    this.buildIndoorNpcs();
    this.buildPlayer();
    this.buildPrompt();
    this.setupInput();
    const atmo = new DayAtmosphereOverlay(this, { depth: 520, intensityScale: 0.28, width: ROOM_W + 200, height: ROOM_H + 200 });
    atmo.apply(gameState.minuteOfDay);
    const unsubAtmo = gameState.onChange(() => atmo.apply(gameState.minuteOfDay));

    this.physics.add.collider(this.player, this.walls);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubAtmo();
      audioEngine.setFootsteps(false);
      this.cleanupCutsceneResources();
      this.cutsceneActive = false;
      this.cutsceneFinishing = false;
    });

    if (this.wakeReason === 'midnight_passout') {
      this.wakeReason = undefined;
      this.startSubuhCutscene({ fromPassout: true, prevPaddy: gameState.paddyState });
    }
  }

  private addStaticCollider(x: number, y: number, w: number, h: number): void {
    const rect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
    this.physics.add.existing(rect, true);
    this.walls.add(rect);
  }

  private buildInteriorMapAndColliders(): void {
    this.add
      .image(0, 0, 'interior-surau')
      .setOrigin(0, 0)
      .setDisplaySize(ROOM_W, ROOM_H)
      .setDepth(0);

    // Subtle warm lantern glows matching the two hanging lanterns on the real map
    if (this.textures.exists('fx-lantern-glow')) {
      this.add
        .image(nx(0.28), ny(0.18), 'fx-lantern-glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.4)
        .setAlpha(0.28)
        .setDepth(4);
      this.add
        .image(nx(0.72), ny(0.18), 'fx-lantern-glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.4)
        .setAlpha(0.28)
        .setDepth(4);
    }

    // Outer perimeter walls (bottom wall leaves doorway gap at x: 0.445..0.555)
    this.addStaticCollider(0, 0, ROOM_W, ny(0.31));
    this.addStaticCollider(0, 0, nx(0.03), ROOM_H);
    this.addStaticCollider(nx(0.97), 0, nx(0.03), ROOM_H);
    this.addStaticCollider(0, ny(0.716), nx(0.445), ny(0.284));
    this.addStaticCollider(nx(0.555), ny(0.716), ROOM_W - nx(0.555), ny(0.284));

    // Top-left & top-right bookshelves + rehal stands
    this.addStaticCollider(nx(0.07), ny(0.28), nx(0.17), ny(0.105));
    this.addStaticCollider(nx(0.76), ny(0.28), nx(0.17), ny(0.105));

    // Center mimbar base
    this.addStaticCollider(nx(0.46), ny(0.29), nx(0.08), ny(0.04));

    // 4 interior wooden pillars (exact base colliders + shaft occluders so Rizal walks behind pillars)
    this.addStaticCollider(nx(0.266), ny(0.375), nx(0.034), ny(0.042));
    this.addStaticCollider(nx(0.700), ny(0.375), nx(0.034), ny(0.042));
    this.addStaticCollider(nx(0.258), ny(0.678), nx(0.038), ny(0.038));
    this.addStaticCollider(nx(0.704), ny(0.678), nx(0.038), ny(0.038));

    const occluders: Array<{ cx: number; cy: number; cw: number; ch: number; depth: number }> = [
      { cx: 216, cy: 100, cw: 19, ch: 188, depth: ny(0.412) },
      { cx: 565, cy: 100, cw: 19, ch: 188, depth: ny(0.412) },
      { cx: 211, cy: 329, cw: 20, ch: 183, depth: ny(0.725) },
      { cx: 569, cy: 329, cw: 20, ch: 183, depth: ny(0.725) },
      // Front cutaway wall + doorway header/pillars render in front of Rizal near the exit
      { cx: 0, cy: 509, cw: 800, ch: 193, depth: ROOM_H },
    ];
    for (const p of occluders) {
      this.add
        .image(0, 0, 'interior-surau')
        .setOrigin(0, 0)
        .setDisplaySize(ROOM_W, ROOM_H)
        .setCrop(p.cx, p.cy, p.cw, p.ch)
        .setDepth(p.depth);
    }
  }

  private createSparkle(x: number, y: number): void {
    const marker = this.add
      .text(Math.round(x), Math.round(y), '✦', {
        fontFamily: 'monospace',
        fontSize: '8.5px',
        color: '#ffd84d',
        stroke: '#1c0f08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(500);

    this.tweens.add({
      targets: marker,
      y: marker.y - 2,
      alpha: 0.7,
      duration: 950,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  private buildHotspots(): void {
    // 1. Rak Kitab (top-left bookshelf)
    this.createSparkle(nx(0.155), ny(0.145));
    this.hotspots.push({
      id: 'kitab',
      label: 'Rak Kitab & Pepatah Adat',
      x: nx(0.155),
      y: ny(0.37),
      radius: 30,
      promptY: ny(0.12),
    });

    // 2. Papan / Info Latihan Silek (top-right wall area)
    this.createSparkle(nx(0.65), ny(0.14));
    this.hotspots.push({
      id: 'silek_info',
      label: 'Info Latihan Silek Surau',
      x: nx(0.65),
      y: ny(0.33),
      radius: 28,
      promptY: ny(0.12),
    });

    // 3. Tikar Tidur (bottom-left & bottom-right rolled mats)
    this.createSparkle(nx(0.12), ny(0.76));
    this.createSparkle(nx(0.88), ny(0.76));
    const getSleepLabel = (): string =>
      canSleepAtSurau(gameState).allowed
        ? 'Tidur di Surau (Ganti Hari & Simpan)'
        : 'Tikar Tidur (Buka 18:30)';

    this.hotspots.push({
      id: 'sleep',
      label: 'Tidur di Surau (Ganti Hari & Simpan)',
      getLabel: getSleepLabel,
      x: nx(0.14),
      y: ny(0.705),
      radius: 32,
      promptY: ny(0.58),
    });
    this.hotspots.push({
      id: 'sleep',
      label: 'Tidur di Surau (Ganti Hari & Simpan)',
      getLabel: getSleepLabel,
      x: nx(0.86),
      y: ny(0.705),
      radius: 32,
      promptY: ny(0.58),
    });

    // 4. Exit door (bottom-center wooden door)
    const cx = ROOM_W / 2;
    this.add
      .text(cx, ny(0.738), '▼ KELUAR', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#ffe082',
        stroke: '#1a0e08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(270);

    this.hotspots.push({
      id: 'exit',
      label: 'Keluar ke Halaman Surau',
      x: cx,
      y: ny(0.745),
      radius: 26,
      promptY: ny(0.64),
    });
  }

  private buildIndoorNpcs(): void {
    const specs: Array<{
      id: CharacterId;
      name: string;
      dialogueKey: string;
      x: number;
      y: number;
    }> = [
      {
        id: 'farel',
        name: 'Farel',
        dialogueKey: 'npc_farel',
        x: nx(0.36),
        y: ny(0.56),
      },
      {
        id: 'bagas',
        name: 'Bagas',
        dialogueKey: 'npc_bagas',
        x: nx(0.78),
        y: ny(0.46),
      },
    ];

    for (const spec of specs) {
      const sprite = this.add.sprite(spec.x, spec.y, spec.id, 24).setOrigin(0.5, 1).setDepth(spec.y);
      if (this.anims.exists(`${spec.id}-idle`)) {
        sprite.anims.play(`${spec.id}-idle`, true);
      }

      const label = this.add
        .text(Math.round(spec.x), Math.round(spec.y - 44), spec.name, {
          fontFamily: 'monospace',
          fontSize: '7px',
          color: '#fff6da',
          stroke: '#1e110a',
          strokeThickness: 3,
          fontStyle: 'bold',
        })
        .setOrigin(0.5, 1)
        .setDepth(550)
        .setVisible(false);

      this.npcs.push({ id: spec.id, sprite, label, x: spec.x, y: spec.y });

      this.hotspots.push({
        id: 'npc',
        label: `Bicara dengan ${spec.name}`,
        x: spec.x,
        y: spec.y,
        radius: 28,
        npcId: spec.id,
        npcName: spec.name,
        dialogueKey: spec.dialogueKey,
        promptY: Math.max(14, spec.y - 54),
      });
    }
  }

  private buildPlayer(): void {
    this.player = this.physics.add.sprite(ROOM_W / 2, ny(0.67), 'rizal', 0);
    this.player.setOrigin(0.5, 1);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setSize(14, 10);
    body.setOffset(9, 36);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(this.player.y);
    this.player.anims.play('rizal-idle-up', true);
  }

  private buildPrompt(): void {
    this.promptBox = this.add.container(0, 0).setDepth(600).setVisible(false);
    this.promptBg = this.add
      .rectangle(0, 0, 120, 18, 0x1a0e08, 0.94)
      .setStrokeStyle(1, 0xffd84d);
    this.promptText = this.add
      .text(0, 0, '[E] Aksi', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#ffe599',
        fontStyle: 'bold',
      })
      .setOrigin(0.5);
    this.promptBox.add([this.promptBg, this.promptText]);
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
    this.keySpace = kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (pointer.leftButtonDown() && !this.isInputBlocked()) {
        this.tryInteract();
      }
    });
  }

  private isInputBlocked(): boolean {
    const closedAt = Number(this.registry.get('uiModalClosedAt') ?? 0);
    return (
      this.busy ||
      this.cutsceneActive ||
      Boolean(this.registry.get('uiModalOpen')) ||
      Date.now() - closedAt < 180
    );
  }

  update(_time: number, delta: number): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (this.isInputBlocked()) {
      this.input.keyboard?.resetKeys();
      body.setVelocity(0, 0);
      this.player.anims.play(`rizal-idle-${this.facing}`, true);
      this.promptBox.setVisible(false);
      audioEngine.setFootsteps(false);
      return;
    }

    let vx = 0;
    let vy = 0;
    if (this.cursors.left.isDown || this.keyA.isDown) vx -= 1;
    if (this.cursors.right.isDown || this.keyD.isDown) vx += 1;
    if (this.cursors.up.isDown || this.keyW.isDown) vy -= 1;
    if (this.cursors.down.isDown || this.keyS.isDown) vy += 1;

    const moving = vx !== 0 || vy !== 0;
    if (moving) {
      audioEngine.unlock();
    }
    const sprinting = moving && this.keyShift.isDown && gameState.stamina > 2;
    const speed = sprinting ? SPRINT_SPEED : WALK_SPEED;
    const movedDist = Math.hypot(this.player.x - this.lastPlayerX, this.player.y - this.lastPlayerY);
    this.lastPlayerX = this.player.x;
    this.lastPlayerY = this.player.y;
    audioEngine.setFootsteps(moving && movedDist > 0.2, sprinting);
    this.player.anims.timeScale = sprinting ? 1.25 : 1.0;

    for (const npc of this.npcs) {
      const present =
        getNpcLocation(npc.id as NpcId, gameState.timeOfDay, gameState.minuteOfDay) === 'surau';
      npc.sprite.setVisible(present);
      if (!present) npc.label.setVisible(false);
    }

    if (moving) {
      const len = Math.hypot(vx, vy);
      body.setVelocity((vx / len) * speed, (vy / len) * speed);
      if (Math.abs(vx) > Math.abs(vy)) {
        this.facing = vx < 0 ? 'left' : 'right';
      } else {
        this.facing = vy < 0 ? 'up' : 'down';
      }
      const blocked = (vx === 0 || (vx < 0 ? body.blocked.left : body.blocked.right)) &&
        (vy === 0 || (vy < 0 ? body.blocked.up : body.blocked.down));
      this.player.anims.play(`rizal-${blocked ? 'idle' : 'walk'}-${this.facing}`, true);
      if (sprinting && !blocked) {
        gameState.consumeStamina((delta / 1000) * 10);
      }
    } else {
      body.setVelocity(0, 0);
      this.player.anims.play(`rizal-idle-${this.facing}`, true);
    }

    this.player.setDepth(this.player.y);

    // Floating NPC name tags when nearby (never show label for hidden scheduled NPCs)
    for (const npc of this.npcs) {
      if (!npc.sprite.visible) {
        npc.label.setVisible(false);
        continue;
      }
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, npc.x, npc.y);
      npc.label.setVisible(hasKnownIdentity(npc.id) && dist <= 56);
    }

    // Step-out exit check at bottom-center wooden door
    if (this.player.y > ny(0.738) && Math.abs(this.player.x - ROOM_W / 2) < 18 && vy > 0) {
      this.exitToOutdoor();
      return;
    }

    // Nearest hotspot
    let best: SurauHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.hotspots) {
      if (
        h.npcId &&
        getNpcLocation(h.npcId as NpcId, gameState.timeOfDay, gameState.minuteOfDay) !== 'surau'
      ) {
        continue;
      }
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, h.x, h.y);
      if (d <= h.radius && d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    this.nearestHotspot = best;

    if (best) {
      const label = best.npcId && !hasKnownIdentity(best.npcId) ? 'Berkenalan' : best.getLabel ? best.getLabel() : best.label;
      this.promptText.setText(`[E] ${label}`);
      this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
      const margin = Math.min(ROOM_W / 2, this.promptText.width / 2 + 9);
      const px = Math.round(Phaser.Math.Clamp(best.x, margin, ROOM_W - margin));
      const py = Math.round(best.promptY ?? Math.max(14, best.y - 46));
      this.promptBox.setPosition(px, py);
      this.promptBox.setVisible(true);
    } else {
      this.promptBox.setVisible(false);
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyE) || Phaser.Input.Keyboard.JustDown(this.keySpace)) {
      this.tryInteract();
    }
  }

  private tryInteract(): void {
    audioEngine.unlock();
    if (!this.nearestHotspot) {
      const slot = gameState.hotbarSlot;
      if (slot === 5) {
        this.game.events.emit('ui:toggle-encyclopedia');
      } else if (slot === 4 && gameState.inventory.makananLapau > 0 && gameState.stamina < 100) {
        gameState.consumeMakanan(1);
        gameState.restoreStamina(35);
        audioEngine.sfxInteract();
        this.game.events.emit('ui:toast', 'Makan Makanan Lapau: +35 Stamina!', '#a5d6a7');
      }
      return;
    }

    const h = this.nearestHotspot;
    audioEngine.sfxInteract();

    if (h.id === 'exit') {
      this.exitToOutdoor();
    } else if (h.id === 'npc' && h.npcId && h.dialogueKey) {
      const script = DIALOGUES[h.dialogueKey];
      this.game.events.emit('ui:dialog', {
        speaker: h.npcName ?? h.label,
        npcId: h.npcId,
        npcExpression: script?.lines.find((l) => l.speaker !== 'Rizal')?.expression ?? 'neutral',
        text: script?.lines[0]?.text ?? 'Halo, Rizal!',
        lines: script?.lines,
      });
    } else if (h.id === 'sleep') {
      const sleepCheck = canSleepAtSurau(gameState);
      if (!sleepCheck.allowed) {
        this.game.events.emit('ui:dialog', {
          speaker: 'Mak Sati',
          npcId: 'mak_sati',
          npcExpression: 'neutral',
          text:
            sleepCheck.reason ??
            'Belum waktunya tidur malam! Tidur di Surau baru bisa dilakukan mulai pukul 18:30.',
        });
        return;
      }
      this.game.events.emit('ui:dialog', {
        speaker: 'Tikar Tidur Surau',
        text: 'Tidur hingga besok pagi? Stamina kembali 100%, padi di sawah bertumbuh, dan progres otomatis tersimpan.',
        lines: DIALOGUES.surau_sleep.lines,
        confirmLabel: 'Tidur',
        onConfirm: () => this.performSleepCycle(),
      });
    } else if (h.id === 'kitab') {
      this.game.events.emit('ui:dialog', {
        speaker: 'Rak Kitab Surau',
        text: '"Adat basandi syarak, syarak basandi Kitabullah." Ingin membuka Buku Catatan Budaya?',
        lines: DIALOGUES.surau_kitab.lines,
        confirmLabel: 'Buka Buku',
        onConfirm: () => this.game.events.emit('ui:open-encyclopedia'),
      });
    } else if (h.id === 'silek_info') {
      this.game.events.emit('ui:dialog', {
        speaker: 'Papan Latihan Silek',
        text: 'Mak Sati menunggu di halaman depan Surau! Keluar pintu Surau dan bicara dengan Mak Sati untuk berlatih.',
        lines: DIALOGUES.surau_silek_info.lines,
      });
    }
  }

  private performSleepCycle(): void {
    if (this.busy || this.cutsceneActive || !canSleepAtSurau(gameState).allowed) return;
    audioEngine.sfxSleep();
    this.startSubuhCutscene({
      fromPassout: false,
      prevPaddy: gameState.paddyState,
    });
  }

  private scheduleCutscene(delayMs: number, fn: () => void): void {
    const timer = this.time.delayedCall(delayMs, () => {
      if (!this.cutsceneActive || !this.scene.isActive()) return;
      fn();
    });
    this.cutsceneTimers.push(timer);
  }

  private createCutsceneOverlayElements(startClosed: boolean): void {
    const cx = ROOM_W / 2;
    const cy = ROOM_H / 2 + 2;
    const coverW = 700;
    const coverH = 420;
    const lidH = 220;

    this.atmosphereOverlay = this.add
      .rectangle(cx, cy, coverW, coverH, 0x10183c, 0)
      .setDepth(820);

    this.darkOverlay = this.add
      .rectangle(cx, cy, coverW, coverH, 0x05060c, startClosed ? 1 : 0)
      .setDepth(840);

    // Top eyelid shutter (closes down to cy, opens upward)
    const topStartY = startClosed ? cy : -44;
    const topSolid = this.add.rectangle(0, 0, coverW, lidH, 0x05060c, 1).setOrigin(0.5, 1);
    const topSoft = this.add.rectangle(0, 0, coverW, 14, 0x05060c, 0.45).setOrigin(0.5, 0);
    this.topEyelid = this.add.container(cx, topStartY, [topSolid, topSoft]).setDepth(860);

    // Bottom eyelid shutter (closes up to cy, opens downward)
    const botStartY = startClosed ? cy : ROOM_H + 44;
    const botSolid = this.add.rectangle(0, 0, coverW, lidH, 0x05060c, 1).setOrigin(0.5, 0);
    const botSoft = this.add.rectangle(0, 0, coverW, 14, 0x05060c, 0.45).setOrigin(0.5, 1);
    this.bottomEyelid = this.add.container(cx, botStartY, [botSolid, botSoft]).setDepth(860);

    this.cutsceneCaption = this.add
      .text(cx, cy, '', {
        fontFamily: 'monospace',
        fontSize: '7.5px',
        color: '#ffe599',
        backgroundColor: '#090b1ad8',
        align: 'center',
        padding: { x: 8, y: 4 },
        wordWrap: { width: ROOM_W - 20 },
      })
      .setOrigin(0.5)
      .setDepth(920)
      .setVisible(false);

    this.cutsceneUiObjects.push(
      this.atmosphereOverlay,
      this.darkOverlay,
      this.topEyelid,
      this.bottomEyelid,
      this.cutsceneCaption
    );
  }

  private animateEyelids(
    topY: number,
    botY: number,
    duration: number,
    ease: string,
    onComplete?: () => void
  ): void {
    if (!this.topEyelid || !this.bottomEyelid) {
      onComplete?.();
      return;
    }
    let finished = 0;
    const handleDone = (): void => {
      finished += 1;
      if (finished >= 2 && this.cutsceneActive && this.scene.isActive()) {
        onComplete?.();
      }
    };
    const t1 = this.tweens.add({
      targets: this.topEyelid,
      y: topY,
      duration,
      ease,
      onComplete: handleDone,
    });
    const t2 = this.tweens.add({
      targets: this.bottomEyelid,
      y: botY,
      duration,
      ease,
      onComplete: handleDone,
    });
    this.cutsceneTweens.push(t1, t2);
  }

  private setCutsceneCaption(text: string | null, yPos = ROOM_H / 2 + 2): void {
    if (!this.cutsceneCaption) return;
    if (!text) {
      this.cutsceneCaption.setVisible(false);
      return;
    }
    this.cutsceneCaption.setPosition(ROOM_W / 2, yPos);
    this.cutsceneCaption.setText(text);
    this.cutsceneCaption.setVisible(true);
  }

  private clearCutsceneActors(): void {
    for (const obj of this.cutsceneActors) {
      if (obj && obj.scene) {
        obj.destroy();
      }
    }
    this.cutsceneActors = [];
  }

  private spawnCutsceneActor(
    id: CharacterId,
    x: number,
    y: number,
    facing: 'down' | 'up' | 'left' | 'right',
    seated = false
  ): void {
    if (seated) {
      // Subtle woven sitting mat/cushion beneath seated youth
      const mat = this.add
        .ellipse(x, y - 1, 20, 7, 0x7c4f28, 0.78)
        .setStrokeStyle(0.75, 0xd8aa6e, 0.85)
        .setDepth(y - 1);
      this.cutsceneActors.push(mat);
    }

    const frameMap: Record<'down' | 'up' | 'left' | 'right', number> = {
      down: 24,
      up: 6,
      left: 12,
      right: 18,
    };

    const sprite = this.add
      .sprite(x, y, id, frameMap[facing])
      .setOrigin(0.5, 1)
      .setDepth(y);

    if (seated) {
      sprite.setScale(1, 0.92);
    }

    const animKey = `${id}-idle-${facing}`;
    if (this.anims.exists(animKey)) {
      sprite.anims.play(animKey, true);
    } else if (facing === 'down' && this.anims.exists(`${id}-idle`)) {
      sprite.anims.play(`${id}-idle`, true);
    } else {
      sprite.setFrame(frameMap[facing]);
    }

    this.cutsceneActors.push(sprite);
  }

  private populateBlink1Wakeup(): void {
    this.clearCutsceneActors();
    // Rizal + anak-anak surau (Farel, Bagas, Rehan, Diki) + Mak Sati standing in dim Subuh Surau
    const standings: Array<{
      id: CharacterId;
      x: number;
      y: number;
      facing: 'down' | 'up' | 'left' | 'right';
    }> = [
      { id: 'mak_sati', x: nx(0.50), y: ny(0.42), facing: 'down' },
      { id: 'rizal', x: nx(0.36), y: ny(0.56), facing: 'right' },
      { id: 'farel', x: nx(0.24), y: ny(0.59), facing: 'right' },
      { id: 'bagas', x: nx(0.64), y: ny(0.55), facing: 'left' },
      { id: 'rehan', x: nx(0.76), y: ny(0.59), facing: 'left' },
      { id: 'diki', x: nx(0.50), y: ny(0.64), facing: 'up' },
    ];
    for (const actor of standings) {
      this.spawnCutsceneActor(actor.id, actor.x, actor.y, actor.facing, false);
    }
  }

  private populateBlink2Prayer(): void {
    this.clearCutsceneActors();
    // Imam: Datuak Rajo Mudo facing Qibla (up) near mihrab
    this.spawnCutsceneActor('datuak_rajo_mudo', nx(0.50), ny(0.32), 'up', false);

    // 4-column neat saf spacing between the interior wooden pillars
    const cols = [nx(0.32), nx(0.44), nx(0.56), nx(0.68)];

    // Saf Cowo 1 (men front row)
    const menRow1: CharacterId[] = ['mak_sati', 'mak_darman', 'uda_hendra', 'rizal'];
    menRow1.forEach((id, i) => {
      this.spawnCutsceneActor(id, cols[i], ny(0.41), 'up', false);
    });

    // Saf Cowo 2 (youth boys row)
    const menRow2: CharacterId[] = ['farel', 'rehan', 'bagas', 'diki'];
    menRow2.forEach((id, i) => {
      this.spawnCutsceneActor(id, cols[i], ny(0.49), 'up', false);
    });

    // Saf Cewe 1 (women row 1, separated neatly behind men's saf, wearing mukena)
    const womenRow1Mukena = ['mukena-white', 'mukena-cream', 'mukena-sage', 'mukena-white'] as const;
    womenRow1Mukena.forEach((key, i) => {
      this.spawnMukenaActor(key, cols[i], ny(0.59));
    });

    // Saf Cewe 2 (women row 2, wearing mukena)
    const womenRow2Mukena = ['mukena-cream', 'mukena-sage', 'mukena-white', 'mukena-cream'] as const;
    womenRow2Mukena.forEach((key, i) => {
      this.spawnMukenaActor(key, cols[i], ny(0.68));
    });
  }

  private spawnMukenaActor(textureKey: string, x: number, y: number, seated = false): void {
    if (seated) {
      const mat = this.add
        .ellipse(x, y - 1, 20, 7, 0x7c4f28, 0.78)
        .setStrokeStyle(0.75, 0xd8aa6e, 0.85)
        .setDepth(y - 1);
      this.cutsceneActors.push(mat);
    }

    const sprite = this.add
      .image(x, y, textureKey)
      .setOrigin(0.5, 1)
      .setDepth(y);
    if (seated) {
      sprite.setScale(1, 0.92);
    }
    this.cutsceneActors.push(sprite);
  }

  private populateBlink3CaritoGathering(): void {
    this.clearCutsceneActors();

    // Datuak Rajo Mudo in front center facing jamaah, accompanied by Mak Sati
    this.spawnCutsceneActor('datuak_rajo_mudo', nx(0.50), ny(0.35), 'down', false);
    this.spawnCutsceneActor('mak_sati', nx(0.38), ny(0.36), 'down', false);

    // Pemuda (front symmetrical arc of 6, all facing up)
    const seatedYouth: Array<{
      id: CharacterId;
      x: number;
      y: number;
      facing: 'down' | 'up' | 'left' | 'right';
    }> = [
      { id: 'uda_hendra', x: nx(0.225), y: ny(0.50), facing: 'up' },
      { id: 'farel', x: nx(0.335), y: ny(0.53), facing: 'up' },
      { id: 'bagas', x: nx(0.445), y: ny(0.55), facing: 'up' },
      { id: 'rizal', x: nx(0.555), y: ny(0.55), facing: 'up' },
      { id: 'rehan', x: nx(0.665), y: ny(0.53), facing: 'up' },
      { id: 'diki', x: nx(0.775), y: ny(0.50), facing: 'up' },
    ];

    for (const youth of seatedYouth) {
      this.spawnCutsceneActor(youth.id, youth.x, youth.y, youth.facing, true);
    }

    // Pemudi (second symmetrical arc of 5, still wearing matching mukena from prayer)
    const seatedPemudiMukena = [
      { key: 'mukena-cream', x: nx(0.28), y: ny(0.62) }, // intan
      { key: 'mukena-white', x: nx(0.39), y: ny(0.65) }, // nisa
      { key: 'mukena-sage', x: nx(0.50), y: ny(0.66) },  // aulia
      { key: 'mukena-cream', x: nx(0.61), y: ny(0.65) }, // uni_rahmi
      { key: 'mukena-white', x: nx(0.72), y: ny(0.62) }, // uni_fitri
    ] as const;

    for (const pemudi of seatedPemudiMukena) {
      this.spawnMukenaActor(pemudi.key, pemudi.x, pemudi.y, true);
    }
  }

  private setNormalActorsVisible(visible: boolean): void {
    this.player.setVisible(visible);
    for (const npc of this.npcs) {
      npc.sprite.setVisible(visible);
      if (!visible) {
        npc.label.setVisible(false);
      }
    }
    if (!visible) {
      this.promptBox.setVisible(false);
    }
  }

  private startSubuhCutscene(options: { fromPassout: boolean; prevPaddy: PaddyState }): void {
    this.cutsceneActive = true;
    this.cutsceneFinishing = false;
    this.busy = true;
    this.cutsceneFromPassout = options.fromPassout;
    this.cutscenePrevPaddy = options.prevPaddy;
    audioEngine.setFootsteps(false);

    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.promptBox.setVisible(false);

    const cy = ROOM_H / 2 + 2;
    this.createCutsceneOverlayElements(options.fromPassout);

    const beginStage1BlackScreen = (): void => {
      if (!this.cutsceneActive) return;
      this.setNormalActorsVisible(false);
      this.darkOverlay?.setAlpha(1);

      if (!options.fromPassout) {
        gameState.sleepAtSurau();
      }

      const stage1Text = options.fromPassout
        ? 'Ketiduran di luar... Anak surau mengantarmu pulang.\nAzan Subuh berkumandang di Nagari...'
        : 'Malam berlalu... Azan Subuh berkumandang di Nagari...';
      this.setCutsceneCaption(stage1Text, cy);

      if (gameState.day > 7 && gameState.day % 7 !== 1) {
        this.scheduleCutscene(950, () => this.finishSubuhCutscene());
        return;
      }
      // Hold black screen briefly before Kedipan 1
      this.scheduleCutscene(1400, () => this.runBlink1Stage());
    };

    if (options.fromPassout) {
      beginStage1BlackScreen();
    } else {
      // Close eyelids smoothly into black screen
      this.animateEyelids(cy, cy, 450, 'Sine.easeIn', () => {
        beginStage1BlackScreen();
      });
    }
  }

  private runBlink1Stage(): void {
    const cy = ROOM_H / 2 + 2;
    this.populateBlink1Wakeup();
    this.darkOverlay?.setAlpha(0);
    this.atmosphereOverlay?.setFillStyle(0x131d47, 0.42);
    this.setCutsceneCaption('Subuh di Surau — Bangun bersama anak-anak surau...', ny(0.88));

    // Eyelids open partially (groggy Subuh waking)
    this.animateEyelids(ny(0.18), ny(0.84), 560, 'Sine.easeOut', () => {
      this.scheduleCutscene(2200, () => {
        this.animateEyelids(cy, cy, 420, 'Sine.easeIn', () => {
          this.scheduleCutscene(200, () => this.runBlink2Stage());
        });
      });
    });
  }

  private runBlink2Stage(): void {
    const cy = ROOM_H / 2 + 2;
    this.populateBlink2Prayer();
    this.atmosphereOverlay?.setFillStyle(0x1b2859, 0.30);
    this.setCutsceneCaption(
      'Shalat Subuh Berjamaah — Datuak Rajo Mudo menjadi Imam...',
      ny(0.88)
    );

    // Eyelids open wide for serene Subuh congregation
    this.animateEyelids(-44, ROOM_H + 44, 560, 'Sine.easeOut', () => {
      this.scheduleCutscene(2800, () => {
        this.animateEyelids(cy, cy, 420, 'Sine.easeIn', () => {
          this.scheduleCutscene(220, () => this.runBlink3CaritoStage());
        });
      });
    });
  }

  private runBlink3CaritoStage(): void {
    this.populateBlink3CaritoGathering();
    // Warm golden-peach dawn (fajar) glow
    this.atmosphereOverlay?.setFillStyle(0xffb566, 0.16);
    this.setCutsceneCaption(
      'Carito Subuh — Pemuda-pemudi Nagari berkumpul menyimak Datuak...',
      ny(0.88)
    );

    // Eyelids open fully to warm dawn light
    this.animateEyelids(-44, ROOM_H + 44, 620, 'Sine.easeOut', () => {
      this.scheduleCutscene(850, () => {
        this.setCutsceneCaption(null);
        const entry = getCaritoForDay(gameState.day);
        this.game.events.emit('ui:carito-subuh', {
          entry,
          day: gameState.day,
          onComplete: () => this.finishSubuhCutscene(),
        });
      });
    });
  }

  private finishSubuhCutscene(): void {
    if (!this.cutsceneActive || this.cutsceneFinishing || !this.scene.isActive()) return;
    this.cutsceneFinishing = true;

    this.cameras.main.fadeOut(280, 255, 240, 205);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (!this.scene.isActive()) return;

      this.cleanupCutsceneResources();

      // Restore Rizal at normal wake position and regular Surau NPCs (Farel & Bagas)
      this.player.setPosition(ROOM_W / 2, ny(0.67));
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(0, 0);
      this.facing = 'up';
      this.player.setDepth(this.player.y);
      this.player.anims.play('rizal-idle-up', true);
      this.setNormalActorsVisible(true);

      this.cameras.main.fadeIn(340, 255, 242, 212);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => {
        if (!this.scene.isActive()) return;
        this.cutsceneActive = false;
        this.cutsceneFinishing = false;
        this.busy = false;

        const nextPaddy = gameState.paddyState;
        const paddyMsg =
          nextPaddy === 'READY_TO_HARVEST'
            ? ' Padi di sawah siap panen!'
            : !this.cutsceneFromPassout &&
                (this.cutscenePrevPaddy !== nextPaddy || nextPaddy === 'GROWING')
              ? ' Padi di sawah bertumbuh!'
              : '';
        const passoutMsg = this.cutsceneFromPassout ? ' (Ketiduran semalam: stamina 70%)' : '';

        questState.markCaritoSubuhDone(gameState.day);
        this.game.events.emit(
          'ui:toast',
          `Pagi Hari ke-${gameState.day} (06:00) — Carito Subuh selesai!${passoutMsg}${paddyMsg}`,
          '#ffe082'
        );
      });
    });
  }

  private cleanupCutsceneResources(): void {
    for (const timer of this.cutsceneTimers) {
      timer.remove(false);
    }
    this.cutsceneTimers = [];

    for (const tween of this.cutsceneTweens) {
      tween.stop();
      tween.remove();
    }
    this.cutsceneTweens = [];

    this.clearCutsceneActors();

    for (const obj of this.cutsceneUiObjects) {
      if (obj && obj.scene) {
        obj.destroy();
      }
    }
    this.cutsceneUiObjects = [];
    this.darkOverlay = null;
    this.atmosphereOverlay = null;
    this.topEyelid = null;
    this.bottomEyelid = null;
    this.cutsceneCaption = null;
  }

  private exitToOutdoor(): void {
    if (this.busy) return;
    this.busy = true;
    audioEngine.sfxInteract();
    this.cameras.main.fadeOut(300, 12, 9, 8);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('OutdoorScene', {
        spawnX: LANDMARKS.surauReturn.x,
        spawnY: LANDMARKS.surauReturn.y,
      });
    });
  }
}
