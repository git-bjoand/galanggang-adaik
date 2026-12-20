import Phaser from 'phaser';
import { gameState } from '../state/GameState';
import { getCultureEntry } from '../data/cultureData';
import { LANDMARKS } from '../data/outdoorLayout';
import { DIALOGUES } from '../data/dialogues';
import type { CharacterId } from '../data/characters';
import { audioEngine } from '../audio/AudioEngine';
import { DayAtmosphereOverlay } from '../ui/DayAtmosphereOverlay';
import { getNpcLocation } from '../data/npcSchedules';
import type { NpcId } from '../data/npcProfiles';
import { questState } from '../state/QuestState';
import { hasKnownIdentity, socialState } from '../state/SocialState';
import { applyMainQuestRewards } from '../state/rewardHelpers';

interface MuseumHotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  cultureId?: string;
  npcId?: CharacterId;
  npcName?: string;
  dialogueKey?: string;
  isExit?: boolean;
  promptY?: number;
  starBadge?: Phaser.GameObjects.Text;
}

interface IndoorNpcVisual {
  id: CharacterId;
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
  x: number;
  y: number;
}

// Proportional to cropped interior-rumah-gadang.jpg (960x619, aspect 1.5509)
// Fits cleanly inside the HUD safe band (screenY 48..308, screenX 118..522)
const ROOM_W = 404;
const ROOM_H = 260;
const WALK_SPEED = 94;
const SPRINT_SPEED = 138;

const nx = (pct: number): number => Math.round(ROOM_W * pct);
const ny = (pct: number): number => Math.round(ROOM_H * pct);

export class RumahGadangScene extends Phaser.Scene {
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

  private hotspots: MuseumHotspot[] = [];
  private nearestHotspot: MuseumHotspot | null = null;
  private npcs: IndoorNpcVisual[] = [];
  private promptBox!: Phaser.GameObjects.Container;
  private promptText!: Phaser.GameObjects.Text;
  private promptBg!: Phaser.GameObjects.Rectangle;

  private transitioning = false;
  private lastPlayerX = 0;
  private lastPlayerY = 0;
  private atmosphere!: DayAtmosphereOverlay;
  private unsubscribeState: (() => void) | null = null;

  constructor() {
    super({ key: 'RumahGadangScene' });
  }

  create(): void {
    this.transitioning = false;
    this.hotspots = [];
    this.nearestHotspot = null;
    this.npcs = [];

    gameState.setLocation('Rumah Gadang');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.cameras.main.setBackgroundColor('#120a07');
    this.cameras.main.setZoom(2).centerOn(ROOM_W / 2, ROOM_H / 2 + 2);
    this.cameras.main.fadeIn(300, 14, 9, 7);

    this.physics.world.setBounds(nx(0.025), ny(0.305), nx(0.95), ny(0.49));
    this.walls = this.physics.add.staticGroup();

    this.buildInteriorMapAndColliders();
    this.buildCulturalHotspots();
    this.buildIndoorNpcs();
    this.buildExitHotspot();
    this.buildPlayer();
    this.buildPrompt();
    this.setupInput();
    this.atmosphere = new DayAtmosphereOverlay(this, { depth: 520, intensityScale: 0.28, width: ROOM_W + 200, height: ROOM_H + 200 });
    this.atmosphere.apply(gameState.minuteOfDay);

    this.physics.add.collider(this.player, this.walls);

    this.unsubscribeState = gameState.onChange(() => {
      this.refreshUnlockedBadges();
      this.atmosphere.apply(gameState.minuteOfDay);
    });
    this.refreshUnlockedBadges();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audioEngine.setFootsteps(false);
      if (this.unsubscribeState) {
        this.unsubscribeState();
        this.unsubscribeState = null;
      }
    });
  }

  private addStaticCollider(x: number, y: number, w: number, h: number): void {
    const rect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
    this.physics.add.existing(rect, true);
    this.walls.add(rect);
  }

  private buildInteriorMapAndColliders(): void {
    this.add
      .image(0, 0, 'interior-rumah-gadang')
      .setOrigin(0, 0)
      .setDisplaySize(ROOM_W, ROOM_H)
      .setDepth(0);

    // Outer perimeter walls (bottom wall leaves doorway gap at x: 0.455..0.545)
    this.addStaticCollider(0, 0, ROOM_W, ny(0.305));
    this.addStaticCollider(0, 0, nx(0.025), ROOM_H);
    this.addStaticCollider(nx(0.975), 0, nx(0.025), ROOM_H);
    this.addStaticCollider(0, ny(0.725), nx(0.455), ny(0.275));
    this.addStaticCollider(nx(0.545), ny(0.725), ROOM_W - nx(0.545), ny(0.275));

    // Left side serving table & dining mat low table
    this.addStaticCollider(nx(0.02), ny(0.43), nx(0.045), ny(0.13));
    this.addStaticCollider(nx(0.125), ny(0.46), nx(0.07), ny(0.08));

    // 4 Tonggak Tuo wooden pillars (foot-only colliders)
    this.addStaticCollider(nx(0.27), ny(0.39), nx(0.025), ny(0.045));
    this.addStaticCollider(nx(0.27), ny(0.60), nx(0.025), ny(0.045));
    this.addStaticCollider(nx(0.705), ny(0.39), nx(0.025), ny(0.045));
    this.addStaticCollider(nx(0.705), ny(0.60), nx(0.025), ny(0.045));

    // Right raised Anjuang railings (stairs open at x: 0.825..0.885) & displays
    this.addStaticCollider(nx(0.755), ny(0.555), nx(0.07), ny(0.07));
    this.addStaticCollider(nx(0.885), ny(0.555), nx(0.09), ny(0.08));
    this.addStaticCollider(nx(0.77), ny(0.30), nx(0.13), ny(0.04));
    this.addStaticCollider(nx(0.775), ny(0.38), nx(0.085), ny(0.065));
    this.addStaticCollider(nx(0.88), ny(0.36), nx(0.095), ny(0.15));
  }

  private buildCulturalHotspots(): void {
    // 6 Hero portraits along the real back wall
    const heroes: Array<{ id: string; label: string; px: number }> = [
      { id: 'hero_hatta', label: 'Foto Bung Hatta', px: 0.075 },
      { id: 'hero_bonjol', label: 'Foto Tuanku Imam Bonjol', px: 0.225 },
      { id: 'hero_rasuna', label: 'Foto H.R. Rasuna Said', px: 0.33 },
      { id: 'hero_rohana', label: 'Foto Rohana Kudus', px: 0.385 },
      { id: 'hero_agus_salim', label: 'Foto H. Agus Salim', px: 0.615 },
      { id: 'hero_sjahrir', label: 'Foto Sutan Sjahrir', px: 0.67 },
    ];

    heroes.forEach((h) => {
      const hx = nx(h.px);
      this.hotspots.push({
        id: h.id,
        label: h.label,
        x: hx,
        y: ny(0.32),
        radius: 22,
        cultureId: h.id,
        promptY: ny(0.08),
        starBadge: this.createUnlockStar(hx, ny(0.11)),
      });
    });

    // 7. Carano & Sirih on the left dining mat
    this.hotspots.push({
      id: 'carano_sirih',
      label: 'Carano & Hidangan Adat',
      x: nx(0.16),
      y: ny(0.5),
      radius: 30,
      cultureId: 'carano_sirih',
      promptY: ny(0.36),
      starBadge: this.createUnlockStar(nx(0.16), ny(0.41)),
    });

    // 8. Tonggak Tuo inner-left pillar
    this.hotspots.push({
      id: 'tonggak_tuo',
      label: 'Tiang & Ukiran Tonggak Tuo',
      x: nx(0.283),
      y: ny(0.62),
      radius: 26,
      cultureId: 'tonggak_tuo',
      promptY: ny(0.44),
      starBadge: this.createUnlockStar(nx(0.283), ny(0.48)),
    });

    // 9. Pakaian Adat on right raised Anjuang
    this.hotspots.push({
      id: 'pakaian_adat',
      label: 'Pakaian Adat Minangkabau',
      x: nx(0.835),
      y: ny(0.36),
      radius: 28,
      cultureId: 'pakaian_adat',
      promptY: ny(0.13),
      starBadge: this.createUnlockStar(nx(0.835), ny(0.17)),
    });

    // 10. Alat Musik Tradisional (Talempong, Saluang, Gandang) on right Anjuang
    this.hotspots.push({
      id: 'alat_musik',
      label: 'Alat Musik Tradisional',
      x: nx(0.855),
      y: ny(0.49),
      radius: 28,
      cultureId: 'alat_musik',
      promptY: ny(0.32),
      starBadge: this.createUnlockStar(nx(0.82), ny(0.36)),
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
        id: 'datuak_rajo_mudo',
        name: 'Datuak Rajo Mudo',
        dialogueKey: 'npc_datuak',
        x: nx(0.5),
        y: ny(0.48),
      },
      {
        id: 'anduang_ros',
        name: 'Anduang Ros',
        dialogueKey: 'npc_anduang',
        x: nx(0.16),
        y: ny(0.64),
      },
      {
        id: 'aulia',
        name: 'Aulia',
        dialogueKey: 'npc_aulia',
        x: nx(0.765),
        y: ny(0.67),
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
        id: `npc_${spec.id}`,
        label: `Bicara dengan ${spec.name}`,
        x: spec.x,
        y: spec.y,
        radius: 30,
        npcId: spec.id,
        npcName: spec.name,
        dialogueKey: spec.dialogueKey,
        promptY: Math.max(14, spec.y - 54),
      });
    }
  }

  private buildExitHotspot(): void {
    const cx = ROOM_W / 2;
    this.add
      .text(cx, ny(0.72), '▼ KELUAR', {
        fontFamily: 'monospace',
        fontSize: '6.5px',
        color: '#ffe082',
        stroke: '#1a0e08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(10);

    this.hotspots.push({
      id: 'exit_rumah_gadang',
      label: 'Keluar ke Nagari',
      x: cx,
      y: ny(0.755),
      radius: 22,
      isExit: true,
      promptY: ny(0.64),
    });
  }

  private createUnlockStar(x: number, y: number): Phaser.GameObjects.Text {
    const star = this.add
      .text(Math.round(x), Math.round(y), '✦', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffd84d',
        stroke: '#1c0f08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(500);

    this.tweens.add({
      targets: star,
      y: star.y - 2,
      alpha: 0.72,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    return star;
  }

  private refreshUnlockedBadges(): void {
    const unlocked = new Set(gameState.unlockedCultureIds);
    this.hotspots.forEach((h) => {
      if (!h.starBadge || !h.cultureId) return;
      const done = unlocked.has(h.cultureId);
      h.starBadge.setText(done ? '★' : '✦');
      h.starBadge.setColor(done ? '#81c784' : '#ffd84d');
    });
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
      .text(0, 0, '[E] Periksa', {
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

    // Floating NPC name tags & schedule presence sync
    for (const npc of this.npcs) {
      const present =
        getNpcLocation(npc.id as NpcId, gameState.timeOfDay, gameState.minuteOfDay) ===
        'rumah_gadang';
      npc.sprite.setVisible(present);
      if (!present) {
        npc.label.setVisible(false);
        continue;
      }
      const dist = Phaser.Math.Distance.Between(this.player.x, this.player.y, npc.x, npc.y);
      npc.label.setVisible(hasKnownIdentity(npc.id) && dist <= 58);
    }

    // Step-out exit check at bottom-center wooden door
    if (this.player.y > ny(0.75) && Math.abs(this.player.x - ROOM_W / 2) < 20 && vy > 0) {
      this.exitToOutdoor();
      return;
    }

    // Nearest hotspot
    let best: MuseumHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.hotspots) {
      if (
        h.npcId &&
        getNpcLocation(h.npcId as NpcId, gameState.timeOfDay, gameState.minuteOfDay) !==
          'rumah_gadang'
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
      if (h.isExit) {
        this.exitToOutdoor();
        return;
      }
      if (h.npcId && h.dialogueKey) {
        audioEngine.sfxInteract();
        const script = DIALOGUES[h.dialogueKey];
        this.game.events.emit('ui:dialog', {
          speaker: h.npcName ?? h.label,
          npcId: h.npcId,
          npcExpression: script?.lines.find((l) => l.speaker !== 'Rizal')?.expression ?? 'neutral',
          text: script?.lines[0]?.text ?? 'Halo, Rizal!',
          lines: script?.lines,
        });
        return;
      }
      if (h.cultureId) {
        audioEngine.sfxInteract();
        const newlyUnlocked = gameState.unlockCulture(h.cultureId);
        if (newlyUnlocked) {
          const entry = getCultureEntry(h.cultureId);
          this.game.events.emit(
            'ui:toast',
            `Catatan Budaya Terbuka: ${entry?.title ?? h.label}!`,
            '#ffe082'
          );
          const mq = questState.evaluateMainQuestTriggers({
            day: gameState.day,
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
            cultureUnlocked: true,
          });
          for (const sq of doneSides) {
            this.game.events.emit('ui:toast', `Lapor tugas: ${sq.title}`, '#fde047');
          }
        }
        this.game.events.emit('ui:open-encyclopedia', h.cultureId);
        return;
      }
    }

    // Hotbar active item fallback inside interior
    const slot = gameState.hotbarSlot;
    if (slot === 4) {
      if (gameState.inventory.makananLapau <= 0) {
        this.game.events.emit('ui:toast', 'Makanan Lapau habis! Beli di Lapau.', '#ffcc80');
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
    this.cameras.main.fadeOut(300, 14, 9, 7);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start('OutdoorScene', {
        spawnX: LANDMARKS.rumahGadangReturn.x,
        spawnY: LANDMARKS.rumahGadangReturn.y,
      });
    });
  }
}
