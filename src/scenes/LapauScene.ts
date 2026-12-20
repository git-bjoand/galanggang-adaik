import Phaser from 'phaser';
import { gameState } from '../state/GameState';
import { LANDMARKS } from '../data/outdoorLayout';
import { DIALOGUES } from '../data/dialogues';
import type { CharacterId } from '../data/characters';
import { audioEngine } from '../audio/AudioEngine';
import { DayAtmosphereOverlay } from '../ui/DayAtmosphereOverlay';
import { getNpcLocation } from '../data/npcSchedules';
import type { NpcId } from '../data/npcProfiles';
import { canStartActivity } from '../data/timeRules';
import { hasKnownIdentity } from '../state/SocialState';

interface LapauHotspot {
  id: 'tek_yanti' | 'npc' | 'exit';
  label: string;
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

// Proportional to cropped interior-lapau.png (880x591, aspect 1.4890)
// Fits cleanly inside the HUD safe band (screenY 48..308, screenX 126..514)
const ROOM_W = 388;
const ROOM_H = 260;
const WALK_SPEED = 94;
const SPRINT_SPEED = 138;
const NASI_KAPAU_PRICE = 500;

const nx = (pct: number): number => Math.round(ROOM_W * pct);
const ny = (pct: number): number => Math.round(ROOM_H * pct);

export class LapauScene extends Phaser.Scene {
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

  private hotspots: LapauHotspot[] = [];
  private nearestHotspot: LapauHotspot | null = null;
  private npcs: IndoorNpcVisual[] = [];
  private promptBox!: Phaser.GameObjects.Container;
  private promptBg!: Phaser.GameObjects.Rectangle;
  private promptText!: Phaser.GameObjects.Text;

  private transitioning = false;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private lapauEntrySfx: Phaser.Sound.BaseSound | null = null;

  constructor() {
    super({ key: 'LapauScene' });
  }

  create(data?: { fromKoa?: boolean }): void {
    this.transitioning = false;
    this.hotspots = [];
    this.nearestHotspot = null;
    this.npcs = [];

    gameState.setLocation('Lapau Tek Yanti');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.cameras.main.setBackgroundColor('#140d09');
    this.cameras.main.setZoom(2).centerOn(ROOM_W / 2, ROOM_H / 2 + 2);
    this.cameras.main.fadeIn(300, 14, 10, 7);

    this.physics.world.setBounds(nx(0.035), ny(0.43), nx(0.93), ny(0.41));
    this.walls = this.physics.add.staticGroup();

    this.buildInteriorMapAndColliders();
    this.buildIndoorNpcs();
    this.buildExitHotspot();
    this.buildPlayer();
    this.buildPrompt();
    this.setupInput();
    const atmo = new DayAtmosphereOverlay(this, { depth: 520, intensityScale: 0.28, width: ROOM_W + 200, height: ROOM_H + 200 });
    atmo.apply(gameState.minuteOfDay);
    const unsubAtmo = gameState.onChange(() => atmo.apply(gameState.minuteOfDay));

    this.physics.add.collider(this.player, this.walls);

    // Play signature Lapau entry SFX (ediGodok.mp3) when entering Lapau
    if (!data?.fromKoa && this.isKoaTableReady() && !audioEngine.isMuted() && this.cache.audio.exists('sfx-edi-godok')) {
      this.lapauEntrySfx = this.sound.add('sfx-edi-godok', { volume: 0.72 });
      this.lapauEntrySfx.play();
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubAtmo();
      audioEngine.setFootsteps(false);
      if (this.lapauEntrySfx) {
        this.lapauEntrySfx.stop();
        this.lapauEntrySfx.destroy();
        this.lapauEntrySfx = null;
      }
    });
  }

  private isKoaTableReady(): boolean {
    return gameState.timeOfDay === 'MALAM' &&
      (['datuak_rajo_mudo', 'mak_darman', 'mak_sati', 'uda_hendra'] as const).every(
        (id) => getNpcLocation(id, gameState.timeOfDay, gameState.minuteOfDay) === 'lapau'
      );
  }

  private addStaticCollider(x: number, y: number, w: number, h: number): void {
    const rect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
    this.physics.add.existing(rect, true);
    this.walls.add(rect);
  }

  private buildInteriorMapAndColliders(): void {
    this.add
      .image(0, 0, 'interior-lapau')
      .setOrigin(0, 0)
      .setDisplaySize(ROOM_W, ROOM_H)
      .setDepth(0);

    // Outer perimeter walls (bottom wall leaves doorway gap at x: 0.435..0.565)
    this.addStaticCollider(0, 0, ROOM_W, ny(0.43));
    this.addStaticCollider(0, 0, nx(0.035), ROOM_H);
    this.addStaticCollider(nx(0.965), 0, nx(0.035), ROOM_H);
    this.addStaticCollider(0, ny(0.785), nx(0.435), ny(0.215));
    this.addStaticCollider(nx(0.565), ny(0.785), ROOM_W - nx(0.565), ny(0.215));

    // Left food counter
    this.addStaticCollider(nx(0.045), ny(0.43), nx(0.365), ny(0.145));

    // Bottom-left barrels & rice sacks
    this.addStaticCollider(nx(0.02), ny(0.635), nx(0.145), ny(0.15));

    // 3 wooden dining tables + benches
    this.addStaticCollider(nx(0.795), ny(0.43), nx(0.145), ny(0.13));
    this.addStaticCollider(nx(0.535), ny(0.585), nx(0.15), ny(0.175));
    this.addStaticCollider(nx(0.825), ny(0.585), nx(0.145), ny(0.175));
  }

  private addNpcVisual(
    id: CharacterId,
    name: string,
    x: number,
    y: number,
    depthOverride?: number,
    facing: 'down' | 'up' | 'left' | 'right' = 'down',
    staticTextureKey?: string,
    labelOffset?: { dx?: number; y?: number }
  ): void {
    const startFrame = facing === 'up' ? 6 : facing === 'left' ? 12 : facing === 'right' ? 18 : 24;
    const useStatic = Boolean(staticTextureKey && this.textures.exists(staticTextureKey));
    const sprite = this.add
      .sprite(x, y, useStatic ? staticTextureKey! : id, useStatic ? 0 : startFrame)
      .setOrigin(0.5, 1)
      .setDepth(depthOverride ?? y);
    if (!useStatic) {
      const idleKey = facing === 'down' ? `${id}-idle` : `${id}-idle-${facing}`;
      if (this.anims.exists(idleKey)) {
        sprite.anims.play(idleKey, true);
      }
    }

    const label = this.add
      .text(
        Math.round(x + (labelOffset?.dx ?? 0)),
        Math.round(labelOffset?.y ?? y - 44),
        name,
        {
          fontFamily: 'monospace',
          fontSize: '7px',
          color: '#fff6da',
          stroke: '#1e110a',
          strokeThickness: 3,
          fontStyle: 'bold',
        }
      )
      .setOrigin(0.5, 1)
      .setDepth(550)
      .setVisible(false);

    this.npcs.push({ id, sprite, label, x, y });
  }

  private buildIndoorNpcs(): void {
    // Tek Yanti is stationed outside Lapau so food purchase works outdoors.
    // Only spawn Nisa & Uni Fitri inside when their schedule places them in 'lapau'.
    const nisaX = nx(0.455);
    const nisaY = ny(0.545);
    this.addNpcVisual('nisa', 'Nisa', nisaX, nisaY);
    this.hotspots.push({
      id: 'npc',
      label: 'Bicara dengan Nisa',
      x: nisaX,
      y: nisaY,
      radius: 30,
      npcId: 'nisa',
      npcName: 'Nisa',
      dialogueKey: 'npc_nisa',
      promptY: Math.max(14, nisaY - 54),
    });

    const fitriX = nx(0.74);
    const fitriY = ny(0.665);
    this.addNpcVisual('uni_fitri', 'Uni Fitri', fitriX, fitriY);
    this.hotspots.push({
      id: 'npc',
      label: 'Bicara dengan Uni Fitri',
      x: fitriX,
      y: fitriY,
      radius: 30,
      npcId: 'uni_fitri',
      npcName: 'Uni Fitri',
      dialogueKey: 'npc_uni_fitri',
      promptY: Math.max(14, fitriY - 54),
    });

    // Koa / domino tabletop occluder so back-row players sit naturally behind the table
    if (this.textures.exists('lapau-koa-tabletop')) {
      this.add
        .image(207, 155, 'lapau-koa-tabletop')
        .setOrigin(0, 0)
        .setDepth(170);
    }

    // MALAM koa table gang: Datuak Rajo Mudo, Mak Darman (back row facing down),
    // Mak Sati & Uda Hendra (front bench facing up).
    const koaPlayers: Array<{
      id: CharacterId;
      name: string;
      label: string;
      x: number;
      y: number;
      depth: number;
      facing: 'down' | 'up';
      dialogueKey: string;
      staticTextureKey?: string;
      labelOffset: { dx: number; y: number };
    }> = [
      {
        id: 'datuak_rajo_mudo',
        name: 'Datuak Rajo Mudo',
        label: 'Datuak',
        x: nx(0.575),
        y: 176,
        depth: 158,
        facing: 'down',
        dialogueKey: 'npc_datuak',
        labelOffset: { dx: -8, y: 132 },
      },
      {
        id: 'mak_darman',
        name: 'Mak Darman',
        label: 'Mak Darman',
        x: nx(0.648),
        y: 176,
        depth: 158,
        facing: 'down',
        dialogueKey: 'npc_pacu',
        labelOffset: { dx: 12, y: 132 },
      },
      {
        id: 'mak_sati',
        name: 'Mak Sati',
        label: 'Mak Sati',
        x: nx(0.575),
        y: 197,
        depth: 202,
        facing: 'up',
        dialogueKey: 'npc_silek',
        staticTextureKey: 'koa-mak-sati-seated',
        labelOffset: { dx: -10, y: 208 },
      },
      {
        id: 'uda_hendra',
        name: 'Uda Hendra',
        label: 'Uda Hendra',
        x: nx(0.648),
        y: 197,
        depth: 202,
        facing: 'up',
        dialogueKey: 'npc_uda_hendra',
        staticTextureKey: 'koa-uda-hendra-seated',
        labelOffset: { dx: 12, y: 208 },
      },
    ];

    for (const p of koaPlayers) {
      this.addNpcVisual(p.id, p.label, p.x, p.y, p.depth, p.facing, p.staticTextureKey, p.labelOffset);
      this.hotspots.push({
        id: 'npc',
        label: `Main Koa • ${p.label}`,
        x: p.x,
        y: p.y,
        radius: 36,
        npcId: p.id,
        npcName: p.name,
        dialogueKey: p.dialogueKey,
        promptY: Math.max(14, p.y - 52),
      });
    }
  }

  private buildExitHotspot(): void {
    const cx = ROOM_W / 2;
    this.add
      .text(cx, ny(0.775), '▼ KELUAR', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#ffe082',
        stroke: '#1a0e08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.hotspots.push({
      id: 'exit',
      label: 'Keluar ke Nagari',
      x: cx,
      y: ny(0.81),
      radius: 22,
      promptY: ny(0.69),
    });
  }

  private buildPlayer(): void {
    // Spawn just inside bottom-center wooden door facing up
    this.player = this.physics.add.sprite(ROOM_W / 2, ny(0.74), 'rizal', 0);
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
      this.transitioning ||
      Boolean(this.registry.get('uiModalOpen')) ||
      Date.now() - closedAt < 180
    );
  }

  update(_time: number, delta: number): void {
    if (this.lapauEntrySfx?.isPlaying && (audioEngine.isMuted() || !this.isKoaTableReady())) this.lapauEntrySfx.stop();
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
        getNpcLocation(npc.id as NpcId, gameState.timeOfDay, gameState.minuteOfDay) === 'lapau';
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
      npc.label.setVisible(hasKnownIdentity(npc.id) && dist <= 66);
    }

    // Step-out exit check at bottom-center wooden door
    if (this.player.y > ny(0.8) && Math.abs(this.player.x - ROOM_W / 2) < 20 && vy > 0) {
      this.exitToOutdoor();
      return;
    }

    // Nearest hotspot
    let best: LapauHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.hotspots) {
      if (
        h.npcId &&
        getNpcLocation(h.npcId as NpcId, gameState.timeOfDay, gameState.minuteOfDay) !== 'lapau'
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
      this.promptText.setText(`[E] ${best.npcId && !hasKnownIdentity(best.npcId) ? 'Berkenalan' : best.label}`);
      this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
      const margin = Math.min(ROOM_W / 2, this.promptText.width / 2 + 9);
      const px = Math.round(Phaser.Math.Clamp(best.x, margin, ROOM_W - margin));
      const py = Math.round(best.promptY ?? Math.max(14, best.y - 48));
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
    if (this.nearestHotspot) {
      const h = this.nearestHotspot;
      if (h.id === 'exit') {
        this.exitToOutdoor();
        return;
      }
      if (h.id === 'tek_yanti') {
        audioEngine.sfxInteract();
        const script = DIALOGUES.lapau;
        this.game.events.emit('ui:dialog', {
          speaker: 'Tek Yanti',
          npcId: 'tek_yanti',
          npcExpression: 'happy',
          text:
            script?.lines[0]?.text ??
            'Nasi Kapau hangat Rp 500 sebungkus! Beli untuk bekal memulihkan stamina?',
          lines: script?.lines,
          confirmLabel: 'Beli Rp 500',
          onConfirm: () => {
            if (gameState.spendMoney(NASI_KAPAU_PRICE)) {
              gameState.addMakanan(1);
              audioEngine.sfxCoin();
              this.game.events.emit('ui:toast', 'Membeli Nasi Kapau! (+1 Makanan Lapau)', '#ffe082');
            } else {
              this.game.events.emit('ui:toast', 'Uang tidak cukup (butuh Rp 500)!', '#ef9a9a');
            }
          },
        });
        return;
      }
      if (h.id === 'npc' && h.npcId && h.dialogueKey) {
        audioEngine.sfxInteract();
        const script = DIALOGUES[h.dialogueKey];
        const canSilek = h.npcId === 'mak_sati' && canStartActivity('silek', gameState).allowed;
        const canKoa =
          !canSilek &&
          this.isKoaTableReady() &&
          (gameState.getQuestFlag('koa_tutorial_done') === true || h.npcId === 'datuak_rajo_mudo') &&
          (h.npcId === 'datuak_rajo_mudo' ||
            h.npcId === 'mak_darman' ||
            h.npcId === 'uda_hendra' || h.npcId === 'mak_sati');
        const firstTimeKoa = gameState.getQuestFlag('koa_tutorial_done') !== true;
        const koaIntroLines =
          h.npcId === 'datuak_rajo_mudo' && firstTimeKoa
            ? [
                {
                  speaker: 'Datuak Rajo Mudo',
                  side: 'right' as const,
                  expression: 'happy',
                  text: 'Eh Ijal, mampir juga ke Lapau malam-malam! Sini duduk di kursi Datuak — biar Datuak ajari cara main Koa!',
                },
                {
                  speaker: 'Rizal',
                  side: 'left' as const,
                  expression: 'neutral',
                  text: 'Boleh, Datuak! Biar aku coba main sama Mak Darman, Mak Sati, dan Uda Hendra.',
                },
              ]
            : script?.lines;
        this.game.events.emit('ui:dialog', {
          speaker: h.npcName ?? h.label,
          npcId: h.npcId,
          npcExpression: script?.lines.find((l) => l.speaker !== 'Rizal')?.expression ?? 'neutral',
          text: koaIntroLines?.[0]?.text ?? 'Halo, Rizal!',
          lines: koaIntroLines,
          ...(canSilek
            ? {
                confirmLabel: 'Mulai Silek',
                onConfirm: () => {
                  if (this.transitioning) return;
                  this.transitioning = true;
                  this.scene.start('SilekScene');
                },
              }
            : canKoa
              ? {
                  confirmLabel: firstTimeKoa ? 'Belajar Koa' : 'Main Koa!',
                  onConfirm: () => {
                    if (this.transitioning) return;
                    this.transitioning = true;
                    this.scene.start('KoaScene');
                  },
                }
              : {}),
        });
        return;
      }
    }

    // Hotbar active item fallback inside interior
    const slot = gameState.hotbarSlot;
    if (slot === 4) {
      if (gameState.inventory.makananLapau <= 0) {
        this.game.events.emit('ui:toast', 'Makanan Lapau habis! Beli di Tek Yanti.', '#ffcc80');
      } else if (gameState.stamina >= 100) {
        this.game.events.emit('ui:toast', 'Stamina sudah penuh!', '#a5d6a7');
      } else {
        gameState.consumeMakanan(1);
        gameState.restoreStamina(35);
        audioEngine.sfxInteract();
        this.game.events.emit('ui:toast', 'Makan Makanan Lapau: +35 Stamina!', '#a5d6a7');
      }
    } else if (slot === 5) {
      this.game.events.emit('ui:toggle-encyclopedia');
    }
  }

  private exitToOutdoor(): void {
    if (this.transitioning) return;
    this.transitioning = true;
    audioEngine.sfxInteract();
    this.cameras.main.fadeOut(300, 14, 10, 7);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('OutdoorScene', {
        spawnX: LANDMARKS.lapauReturn.x,
        spawnY: LANDMARKS.lapauReturn.y,
      });
    });
  }
}
