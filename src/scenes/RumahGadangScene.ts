import Phaser from 'phaser';
import { gameState } from '../state/GameState';
import { getCultureEntry } from '../data/cultureData';
import { LANDMARKS } from '../data/outdoorLayout';
import { audioEngine } from '../audio/AudioEngine';

interface MuseumHotspot {
  id: string;
  label: string;
  x: number;
  y: number;
  radius: number;
  cultureId?: string;
  isExit?: boolean;
  isWallFrame?: boolean;
  promptY?: number;
  starBadge?: Phaser.GameObjects.Text;
}

// Fits 100% cleanly inside the HUD safe band (screenY 74..288, screenX 90..550)
const ROOM_W = 460;
const ROOM_H = 214;
const CAM_OFFSET_X = 90;
const CAM_OFFSET_Y = 74;
const WALK_SPEED = 94;
const SPRINT_SPEED = 138;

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
  private promptBox!: Phaser.GameObjects.Container;
  private promptText!: Phaser.GameObjects.Text;
  private promptBg!: Phaser.GameObjects.Rectangle;

  private transitioning = false;
  private unsubscribeState: (() => void) | null = null;

  constructor() {
    super({ key: 'RumahGadangScene' });
  }

  create(): void {
    this.transitioning = false;
    this.hotspots = [];
    this.nearestHotspot = null;

    gameState.setLocation('Rumah Gadang');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.cameras.main.setBackgroundColor('#120a07');
    this.cameras.main.setZoom(2).centerOn(320 - CAM_OFFSET_X, 180 - CAM_OFFSET_Y);
    this.cameras.main.fadeIn(300, 14, 9, 7);

    this.physics.world.setBounds(16, 68, ROOM_W - 32, ROOM_H - 78);
    this.walls = this.physics.add.staticGroup();

    this.drawInteriorBase();
    this.buildTonggakTuoPillars();
    this.buildCulturalObjects();
    this.buildExitStairs();
    this.buildPlayer();
    this.buildPrompt();
    this.setupInput();

    this.physics.add.collider(this.player, this.walls);

    this.unsubscribeState = gameState.onChange(() => {
      this.refreshUnlockedBadges();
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

  private drawInteriorBase(): void {
    const g = this.add.graphics().setDepth(0);

    // Outer carved timber frame
    g.fillStyle(0x2a160c);
    g.fillRect(0, 0, ROOM_W, ROOM_H);
    g.lineStyle(2, 0xc8993a, 0.85);
    g.strokeRect(1, 1, ROOM_W - 2, ROOM_H - 2);

    // Hardwood floor planks
    for (let y = 66; y < ROOM_H - 8; y += 12) {
      const shade = ((y / 12) | 0) % 2 === 0 ? 0x623b23 : 0x58341e;
      g.fillStyle(shade);
      g.fillRect(14, y, ROOM_W - 28, 11);
      g.fillStyle(0x422514);
      g.fillRect(14, y + 11, ROOM_W - 28, 1);
      for (let x = 34 + (((y / 12) | 0) % 2) * 30; x < ROOM_W - 20; x += 60) {
        g.fillStyle(0x3a2011);
        g.fillRect(x, y, 1, 11);
      }
    }

    // Center ceremonial Minang Songket runner carpet
    const cx = ROOM_W / 2;
    g.fillStyle(0x7c1919);
    g.fillRect(cx - 38, 76, 76, 122);
    g.lineStyle(2, 0xd8a83c);
    g.strokeRect(cx - 36, 78, 72, 118);
    g.fillStyle(0xe0b443);
    for (let cy = 92; cy <= 184; cy += 22) {
      g.fillTriangle(cx, cy - 4, cx + 5, cy, cx, cy + 4);
      g.fillTriangle(cx, cy - 4, cx - 5, cy, cx, cy + 4);
    }

    // Back carved wood wall (y: 8..66)
    g.fillStyle(0x3d2113);
    g.fillRect(14, 8, ROOM_W - 28, 58);
    g.fillStyle(0x4d2a18);
    g.fillRect(18, 16, ROOM_W - 36, 44);

    // Ukiran Minang crimson & gold valance (Tabir) along top
    g.fillStyle(0x8e1c1c);
    g.fillRect(14, 8, ROOM_W - 28, 9);
    g.fillStyle(0xe5b842);
    for (let x = 20; x < ROOM_W - 24; x += 16) {
      g.fillTriangle(x, 17, x + 8, 21, x + 16, 17);
    }

    // Wainscoting trim
    g.fillStyle(0x28140b);
    g.fillRect(14, 62, ROOM_W - 28, 5);
    g.fillStyle(0xc8993a);
    g.fillRect(14, 61, ROOM_W - 28, 1);

    // Side windows with Nagari green view
    const drawSideWindow = (wx: number, wy: number) => {
      g.fillStyle(0x24130a);
      g.fillRect(wx, wy, 10, 38);
      g.fillStyle(0x6fb87c);
      g.fillRect(wx + 2, wy + 4, 6, 30);
      g.fillStyle(0x4a2815);
      g.fillRect(wx + 2, wy + 18, 6, 3);
    };
    drawSideWindow(4, 142);
    drawSideWindow(ROOM_W - 14, 142);

    // Subtle gallery plaque header
    this.add
      .text(cx, 9, 'GALERI BUDAYA & PAHLAWAN MINANGKABAU', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#ffe599',
        fontStyle: 'bold',
      })
      .setOrigin(0.5, 0)
      .setDepth(2);

    // Room wall colliders
    this.addStaticCollider(0, 0, ROOM_W, 68);
    this.addStaticCollider(0, 0, 16, ROOM_H);
    this.addStaticCollider(ROOM_W - 16, 0, 16, ROOM_H);
    this.addStaticCollider(0, ROOM_H - 10, cx - 28, 10);
    this.addStaticCollider(cx + 28, ROOM_H - 10, ROOM_W - (cx + 28), 10);
  }

  private buildTonggakTuoPillars(): void {
    const pillarXs = [104, 174, 286, 356];
    const baseY = 136;

    pillarXs.forEach((px) => {
      const container = this.add.container(px, baseY).setDepth(baseY);
      const pg = this.add.graphics();

      // Pillar shadow
      pg.fillStyle(0x1a0d07, 0.45);
      pg.fillEllipse(0, 2, 24, 9);

      // Stone & carved timber plinth
      pg.fillStyle(0x4a3b31);
      pg.fillRect(-9, -7, 18, 9);
      pg.fillStyle(0xd8a83c);
      pg.fillRect(-8, -9, 16, 3);

      // Tall wooden shaft (extends upward so player walks behind naturally)
      pg.fillStyle(0x522a16);
      pg.fillRect(-7, -62, 14, 54);
      pg.fillStyle(0x6d3b21);
      pg.fillRect(-4, -62, 4, 54);
      pg.fillStyle(0x3a1c0d);
      pg.fillRect(3, -62, 4, 54);

      // Gold carved Minang bands on pillar
      pg.fillStyle(0xe0b243);
      pg.fillRect(-7, -52, 14, 3);
      pg.fillRect(-7, -30, 14, 3);
      pg.fillStyle(0x9b1c1c);
      pg.fillRect(-7, -49, 14, 3);

      // Capital beam
      pg.fillStyle(0x3a1b0e);
      pg.fillRect(-10, -66, 20, 5);

      container.add(pg);

      // Foot-only collider at pillar base
      this.addStaticCollider(px - 7, baseY - 6, 14, 8);
    });

    // Mark the inner-left Tonggak Tuo as interactive hotspot
    const badge = this.createUnlockStar(174, baseY - 70);
    this.hotspots.push({
      id: 'tonggak_tuo',
      label: 'Tiang & Ukiran Tonggak Tuo',
      x: 174,
      y: baseY,
      radius: 34,
      cultureId: 'tonggak_tuo',
      promptY: baseY - 76,
      starBadge: badge,
    });
  }

  private buildCulturalObjects(): void {
    // 1. Lemari Pakaian Adat (Left side)
    const lemariX = 48;
    const lemariY = 122;
    const lemari = this.add.container(lemariX, lemariY).setDepth(lemariY);
    const lg = this.add.graphics();
    lg.fillStyle(0x1f1008, 0.45);
    lg.fillRect(-22, -3, 44, 8);
    lg.fillStyle(0x4b2614);
    lg.fillRect(-20, -40, 40, 42);
    lg.lineStyle(1.5, 0xd8a83c);
    lg.strokeRect(-20, -40, 40, 42);
    lg.fillStyle(0x261714);
    lg.fillRect(-15, -35, 30, 30);
    lemari.add(lg);
    if (this.textures.exists('culture-pakaian_adat')) {
      const mini = this.add.image(0, -20, 'culture-pakaian_adat').setDisplaySize(24, 24);
      lemari.add(mini);
    }
    this.addStaticCollider(lemariX - 20, lemariY - 10, 40, 12);
    this.hotspots.push({
      id: 'pakaian_adat',
      label: 'Lemari Pakaian Adat',
      x: lemariX,
      y: lemariY,
      radius: 40,
      cultureId: 'pakaian_adat',
      promptY: lemariY - 48,
      starBadge: this.createUnlockStar(lemariX, lemariY - 44),
    });

    // 2-7. 6 Bingkai Foto Pahlawan Minang evenly spaced along back wall (all well inside safe band)
    const heroes: Array<{ id: string; label: string; x: number }> = [
      { id: 'hero_hatta', label: 'Foto Bung Hatta', x: 86 },
      { id: 'hero_bonjol', label: 'Foto Tuanku Imam Bonjol', x: 144 },
      { id: 'hero_rasuna', label: 'Foto H.R. Rasuna Said', x: 202 },
      { id: 'hero_rohana', label: 'Foto Rohana Kudus', x: 258 },
      { id: 'hero_agus_salim', label: 'Foto H. Agus Salim', x: 316 },
      { id: 'hero_sjahrir', label: 'Foto Sutan Sjahrir', x: 374 },
    ];

    heroes.forEach((h) => {
      const frame = this.add.container(h.x, 42).setDepth(5);
      const fg = this.add.graphics();
      fg.fillStyle(0x2a140a);
      fg.fillRect(-14, -15, 28, 30);
      fg.lineStyle(1.5, 0xe2b44b);
      fg.strokeRect(-13, -14, 26, 28);
      frame.add(fg);

      const texKey = `culture-${h.id}`;
      if (this.textures.exists(texKey)) {
        const img = this.add.image(0, 0, texKey).setDisplaySize(22, 22);
        frame.add(img);
      }

      this.hotspots.push({
        id: h.id,
        label: h.label,
        x: h.x,
        y: 78,
        radius: 27,
        cultureId: h.id,
        isWallFrame: true,
        promptY: 14,
        starBadge: this.createUnlockStar(h.x, 23),
      });
    });

    // 8. Meja Carano & Sirih (Center ceremonial table between inner pillars)
    const caranoX = ROOM_W / 2;
    const caranoY = 136;
    const carano = this.add.container(caranoX, caranoY).setDepth(caranoY);
    const cg = this.add.graphics();
    cg.fillStyle(0x190c06, 0.45);
    cg.fillEllipse(0, 4, 48, 14);
    cg.fillStyle(0x522a16);
    cg.fillRect(-20, -16, 40, 18);
    cg.fillStyle(0x8e1c1c);
    cg.fillRect(-18, -14, 36, 12);
    cg.lineStyle(1, 0xe5b842);
    cg.strokeRect(-18, -14, 36, 12);
    carano.add(cg);
    if (this.textures.exists('culture-carano_sirih')) {
      carano.add(this.add.image(0, -12, 'culture-carano_sirih').setDisplaySize(20, 20));
    }
    this.addStaticCollider(caranoX - 20, caranoY - 10, 40, 12);
    this.hotspots.push({
      id: 'carano_sirih',
      label: 'Meja Carano & Sirih',
      x: caranoX,
      y: caranoY,
      radius: 34,
      cultureId: 'carano_sirih',
      promptY: caranoY - 34,
      starBadge: this.createUnlockStar(caranoX, caranoY - 26),
    });

    // 9. Alat Musik Tradisional (Right side rack: Talempong, Saluang, Gandang)
    const musikX = 412;
    const musikY = 122;
    const musik = this.add.container(musikX, musikY).setDepth(musikY);
    const mg = this.add.graphics();
    mg.fillStyle(0x1f1008, 0.45);
    mg.fillRect(-22, -2, 44, 8);
    mg.fillStyle(0x4e2715);
    mg.fillRect(-20, -34, 40, 36);
    mg.lineStyle(1.5, 0xd8a83c);
    mg.strokeRect(-20, -34, 40, 36);
    mg.fillStyle(0x7c1919);
    mg.fillRect(-16, -30, 32, 22);
    musik.add(mg);
    if (this.textures.exists('culture-alat_musik')) {
      musik.add(this.add.image(0, -19, 'culture-alat_musik').setDisplaySize(26, 26));
    }
    this.addStaticCollider(musikX - 20, musikY - 10, 40, 12);
    this.hotspots.push({
      id: 'alat_musik',
      label: 'Alat Musik Tradisional',
      x: musikX,
      y: musikY,
      radius: 40,
      cultureId: 'alat_musik',
      promptY: musikY - 44,
      starBadge: this.createUnlockStar(musikX, musikY - 40),
    });
  }

  private buildExitStairs(): void {
    const cx = ROOM_W / 2;
    const g = this.add.graphics().setDepth(2);
    g.fillStyle(0x3a1f12);
    g.fillRect(cx - 26, ROOM_H - 14, 52, 14);
    g.fillStyle(0xc99838);
    g.fillRect(cx - 24, ROOM_H - 12, 48, 2);
    g.fillRect(cx - 24, ROOM_H - 7, 48, 2);
    g.fillRect(cx - 24, ROOM_H - 3, 48, 1);

    this.add
      .text(cx, ROOM_H - 20, '▼ KELUAR', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#ffe082',
        stroke: '#1a0e08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(3);

    this.hotspots.push({
      id: 'exit_rumah_gadang',
      label: 'Keluar ke Nagari',
      x: cx,
      y: ROOM_H - 10,
      radius: 20,
      isExit: true,
      promptY: ROOM_H - 58,
    });
  }

  private createUnlockStar(x: number, y: number): Phaser.GameObjects.Text {
    return this.add
      .text(Math.round(x), Math.round(y), '★', {
        fontFamily: 'monospace',
        fontSize: '9px',
        color: '#ffd84d',
        stroke: '#1c0f08',
        strokeThickness: 2,
      })
      .setOrigin(0.5)
      .setDepth(500);
  }

  private refreshUnlockedBadges(): void {
    const unlocked = new Set(gameState.unlockedCultureIds);
    this.hotspots.forEach((h) => {
      if (!h.starBadge || !h.cultureId) return;
      const done = unlocked.has(h.cultureId);
      h.starBadge.setText(done ? '★' : '!');
      h.starBadge.setColor(done ? '#81c784' : '#ffd84d');
    });
  }

  private buildPlayer(): void {
    // Spawn slightly north of exit radius (20px) and south of Carano (34px) so entry is uncluttered
    this.player = this.physics.add.sprite(ROOM_W / 2, 180, 'rizal', 0);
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
      Phaser.Input.Keyboard.JustDown(this.keyE);
      Phaser.Input.Keyboard.JustDown(this.keySpace);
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
    audioEngine.setFootsteps(moving, sprinting);

    if (moving) {
      const len = Math.hypot(vx, vy);
      body.setVelocity((vx / len) * speed, (vy / len) * speed);
      if (Math.abs(vx) > Math.abs(vy)) {
        this.facing = vx < 0 ? 'left' : 'right';
      } else {
        this.facing = vy < 0 ? 'up' : 'down';
      }
      this.player.anims.play(`rizal-walk-${this.facing}`, true);
      if (sprinting) {
        gameState.consumeStamina((delta / 1000) * 10);
      }
    } else {
      body.setVelocity(0, 0);
      this.player.anims.play(`rizal-idle-${this.facing}`, true);
    }

    this.player.setDepth(this.player.y);

    // Step-out exit check at bottom stair rug
    if (this.player.y > ROOM_H - 12 && Math.abs(this.player.x - ROOM_W / 2) < 24 && vy > 0) {
      this.exitToOutdoor();
      return;
    }

    // Nearest hotspot
    let best: MuseumHotspot | null = null;
    let bestDist = Infinity;
    for (const h of this.hotspots) {
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, h.x, h.y);
      if (d <= h.radius && d < bestDist) {
        best = h;
        bestDist = d;
      }
    }
    this.nearestHotspot = best;

    if (best) {
      this.promptText.setText(`[E] ${best.label}`);
      this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
      const px = Math.round(Phaser.Math.Clamp(best.x, 82, ROOM_W - 82));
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
