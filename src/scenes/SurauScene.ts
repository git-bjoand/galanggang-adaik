import Phaser from 'phaser';
import { gameState } from '../state/GameState';
import { LANDMARKS } from '../data/outdoorLayout';
import { audioEngine } from '../audio/AudioEngine';
import { DIALOGUES } from '../data/dialogues';
import { canSleepAtSurau } from '../data/timeRules';

interface SurauHotspot {
  id: 'sleep' | 'kitab' | 'silek_info' | 'exit';
  label: string;
  getLabel?: () => string;
  x: number;
  y: number;
  radius: number;
  promptY?: number;
}

interface SurauInitData {
  wakeReason?: 'midnight_passout';
}

// Fits 100% cleanly inside the HUD safe band (screenY 74..288, screenX 120..520)
const ROOM_W = 400;
const ROOM_H = 214;
const CAM_OFFSET_X = 120;
const CAM_OFFSET_Y = 74;
const WALK_SPEED = 92;
const SPRINT_SPEED = 136;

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
  private promptBox!: Phaser.GameObjects.Container;
  private promptBg!: Phaser.GameObjects.Rectangle;
  private promptText!: Phaser.GameObjects.Text;
  private sleepBanner!: Phaser.GameObjects.Text;

  private busy = false;
  private wakeReason?: 'midnight_passout';

  constructor() {
    super({ key: 'SurauScene' });
  }

  init(data?: SurauInitData): void {
    this.wakeReason = data?.wakeReason;
  }

  create(): void {
    this.busy = false;
    this.hotspots = [];
    this.nearestHotspot = null;

    gameState.setLocation('Surau');
    if (this.scene.isActive('UIScene')) {
      this.scene.bringToTop('UIScene');
    }

    this.cameras.main.setBackgroundColor('#0f0b09');
    this.cameras.main.setZoom(2).centerOn(320 - CAM_OFFSET_X, 180 - CAM_OFFSET_Y);
    this.cameras.main.fadeIn(300, 12, 9, 8);

    this.physics.world.setBounds(16, 68, ROOM_W - 32, ROOM_H - 78);
    this.walls = this.physics.add.staticGroup();

    this.drawSurauInterior();
    this.buildFurnitureAndHotspots();
    this.buildPlayer();
    this.buildPrompt();
    this.setupInput();

    this.physics.add.collider(this.player, this.walls);

    this.sleepBanner = this.add
      .text(ROOM_W / 2, ROOM_H / 2, 'Zzz... Malam berlalu dengan tenang di Surau...', {
        fontFamily: 'monospace',
        fontSize: '10px',
        color: '#ffe599',
        backgroundColor: '#090b1ad0',
        padding: { x: 10, y: 6 },
      })
      .setOrigin(0.5)
      .setDepth(900)
      .setVisible(false);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      audioEngine.setFootsteps(false);
    });

    if (this.wakeReason === 'midnight_passout') {
      this.wakeReason = undefined;
      this.time.delayedCall(380, () => {
        this.game.events.emit('ui:dialog', {
          speaker: 'Mak Sati',
          npcId: 'mak_sati',
          npcExpression: 'sigh',
          text: `Semalam kau ketiduran di luar sampai pukul 24:00, Zal! Untung anak surau mengantarmu pulang. Hari ${gameState.day} PAGI (06:00) — stamina pulih 70%.`,
        });
      });
    }
  }

  private addStaticCollider(x: number, y: number, w: number, h: number): void {
    const rect = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, 0);
    this.physics.add.existing(rect, true);
    this.walls.add(rect);
  }

  private drawSurauInterior(): void {
    const g = this.add.graphics().setDepth(0);

    // Outer frame with subtle gilded border
    g.fillStyle(0x28180e);
    g.fillRect(0, 0, ROOM_W, ROOM_H);
    g.lineStyle(2, 0xc89a3e, 0.85);
    g.strokeRect(1, 1, ROOM_W - 2, ROOM_H - 2);

    // Timber floor
    for (let y = 64; y < ROOM_H - 10; y += 12) {
      g.fillStyle(((y / 12) | 0) % 2 === 0 ? 0x6f4a2d : 0x654328);
      g.fillRect(14, y, ROOM_W - 28, 11);
      g.fillStyle(0x4b301b);
      g.fillRect(14, y + 11, ROOM_W - 28, 1);
    }

    // Back woven bamboo wall (Dinding Bilik)
    g.fillStyle(0x7c5a37);
    g.fillRect(14, 10, ROOM_W - 28, 54);
    g.fillStyle(0x694a2c);
    for (let x = 18; x < ROOM_W - 18; x += 12) {
      g.fillRect(x, 10, 2, 54);
    }
    for (let y = 16; y < 64; y += 10) {
      g.fillRect(14, y, ROOM_W - 28, 2);
    }
    // Wood trim
    g.fillStyle(0x3a2011);
    g.fillRect(14, 60, ROOM_W - 28, 5);
    g.fillRect(14, 8, ROOM_W - 28, 5);

    // Proper Pointed Arched Mihrab Niche on back-left
    const mx = 58;
    const mBaseY = 60;
    // Outer wooden carved surround
    g.fillStyle(0x3a1f10);
    g.fillRect(mx - 24, 14, 48, 46);
    // Pointed arch silhouette (emerald interior)
    g.fillStyle(0x214431);
    g.fillRect(mx - 18, 34, 36, 26);
    g.fillCircle(mx, 34, 18);
    g.fillTriangle(mx - 17, 29, mx, 15, mx + 17, 29);
    // Inner darker prayer recess
    g.fillStyle(0x163122);
    g.fillRect(mx - 13, 36, 26, 24);
    g.fillCircle(mx, 36, 13);
    g.fillTriangle(mx - 12, 32, mx, 21, mx + 12, 32);
    // Gilded arch outline & hanging brass lantern
    g.lineStyle(1.5, 0xe0b443);
    g.strokeRect(mx - 23, 15, 46, 45);
    g.lineBetween(mx - 18, mBaseY, mx - 18, 32);
    g.lineBetween(mx + 18, mBaseY, mx + 18, 32);
    g.lineBetween(mx - 18, 32, mx, 16);
    g.lineBetween(mx + 18, 32, mx, 16);
    // Hanging lamp chain + lantern
    g.fillStyle(0xd8a83c);
    g.fillRect(mx - 1, 21, 2, 9);
    g.fillStyle(0xffe082);
    g.fillCircle(mx, 33, 3);

    // Woven Pandan Prayer Mats (Tikar Pandan) on left/center floor
    const drawPandanMat = (px: number, py: number, pw: number, ph: number) => {
      g.fillStyle(0xb99d62);
      g.fillRect(px, py, pw, ph);
      g.lineStyle(1.5, 0x3b6e42);
      g.strokeRect(px + 2, py + 2, pw - 4, ph - 4);
      g.fillStyle(0x4a8251);
      g.fillRect(px + 6, py + 5, pw - 12, 3);
      g.fillRect(px + 6, py + ph - 8, pw - 12, 3);
    };
    drawPandanMat(34, 82, 134, 44);
    drawPandanMat(34, 136, 134, 44);

    // Soft smooth additive lantern glows (no hard-edged circle banding)
    if (this.textures.exists('fx-lantern-glow')) {
      this.add
        .image(mx, 36, 'fx-lantern-glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.8)
        .setAlpha(0.35)
        .setDepth(4);
      this.add
        .image(316, 126, 'fx-lantern-glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(2.1)
        .setAlpha(0.28)
        .setDepth(4);
    }

    // Exit rug at bottom center
    const cx = ROOM_W / 2;
    g.fillStyle(0x422515);
    g.fillRect(cx - 26, ROOM_H - 14, 52, 14);
    g.fillStyle(0xc89a3e);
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

    // Room wall colliders
    this.addStaticCollider(0, 0, ROOM_W, 66);
    this.addStaticCollider(0, 0, 16, ROOM_H);
    this.addStaticCollider(ROOM_W - 16, 0, 16, ROOM_H);
    this.addStaticCollider(0, ROOM_H - 10, cx - 28, 10);
    this.addStaticCollider(cx + 28, ROOM_H - 10, ROOM_W - (cx + 28), 10);
  }

  private buildFurnitureAndHotspots(): void {
    // 1. Rak Kitab (Back-center-left)
    const kitabX = 138;
    const kitabY = 66;
    const kitab = this.add.container(kitabX, kitabY).setDepth(kitabY);
    const kg = this.add.graphics();
    kg.fillStyle(0x4b2814);
    kg.fillRect(-24, -34, 48, 36);
    kg.lineStyle(1, 0xc99838);
    kg.strokeRect(-24, -34, 48, 36);
    const colors = [0x2f7d4b, 0x8f2424, 0xd8a83c, 0x2b5f8f, 0x2f7d4b, 0xa83a24];
    colors.forEach((col, i) => {
      kg.fillStyle(col);
      kg.fillRect(-19 + i * 6, -29, 5, 10);
      kg.fillRect(-19 + i * 6, -15, 5, 10);
    });
    kitab.add(kg);
    this.addStaticCollider(kitabX - 24, kitabY - 10, 48, 12);
    this.hotspots.push({
      id: 'kitab',
      label: 'Rak Kitab & Pepatah Adat',
      x: kitabX,
      y: kitabY + 8,
      radius: 34,
      promptY: 16,
    });

    // 2. Papan Jadwal Silek (Back-center-right wall)
    const silekX = 232;
    const silekY = 38;
    const sg = this.add.graphics().setDepth(5);
    sg.fillStyle(0x3a1e10);
    sg.fillRect(silekX - 28, silekY - 14, 56, 28);
    sg.lineStyle(1, 0xd8a83c);
    sg.strokeRect(silekX - 27, silekY - 13, 54, 26);
    this.add
      .text(silekX, silekY, 'SILEK\nSURAU', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#ffe599',
        align: 'center',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(6);
    this.hotspots.push({
      id: 'silek_info',
      label: 'Papan Latihan Silek',
      x: silekX,
      y: 74,
      radius: 32,
      promptY: 14,
    });

    // 3. Tikar Tidur + Bantal + Sarung (Right side — Sleep & Save!)
    const bedX = 324;
    const bedY = 132;
    const bed = this.add.container(bedX, bedY).setDepth(10);
    const bg = this.add.graphics();
    bg.fillStyle(0xc5a86b);
    bg.fillRect(-32, -38, 64, 76);
    bg.lineStyle(2, 0x5c3c22);
    bg.strokeRect(-32, -38, 64, 76);
    // Bolster & pillow
    bg.fillStyle(0xf5efe0);
    bg.fillRoundedRect(-20, -32, 40, 14, 4);
    bg.lineStyle(1, 0xb8a890);
    bg.strokeRoundedRect(-20, -32, 40, 14, 4);
    // Plaid Minang sarung blanket
    bg.fillStyle(0x285443);
    bg.fillRect(-24, -10, 48, 42);
    bg.fillStyle(0x8f2222);
    bg.fillRect(-24, 2, 48, 5);
    bg.fillRect(-24, 18, 48, 5);
    bg.fillStyle(0xe0b443);
    bg.fillRect(-9, -10, 4, 42);
    bg.fillRect(9, -10, 4, 42);
    bed.add(bg);

    this.add
      .text(bedX, bedY - 46, 'TIKAR TIDUR', {
        fontFamily: 'monospace',
        fontSize: '7px',
        color: '#ffe599',
        stroke: '#1d100a',
        strokeThickness: 2,
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(20);

    this.hotspots.push({
      id: 'sleep',
      label: 'Tidur di Surau (Ganti Hari & Simpan)',
      getLabel: () =>
        canSleepAtSurau(gameState).allowed
          ? 'Tidur di Surau (Ganti Hari & Simpan)'
          : 'Tikar Tidur (Buka 18:30)',
      x: bedX,
      y: bedY,
      radius: 46,
      promptY: 74,
    });

    // 4. Exit door hotspot
    this.hotspots.push({
      id: 'exit',
      label: 'Keluar ke Halaman Surau',
      x: ROOM_W / 2,
      y: ROOM_H - 10,
      radius: 20,
      promptY: ROOM_H - 58,
    });
  }

  private buildPlayer(): void {
    // Spawn north of exit radius (20px) so [E] Keluar does not pop up over Rizal on entry
    this.player = this.physics.add.sprite(ROOM_W / 2, 174, 'rizal', 0);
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

    // Step-out exit check
    if (this.player.y > ROOM_H - 12 && Math.abs(this.player.x - ROOM_W / 2) < 24 && vy > 0) {
      this.exitToOutdoor();
      return;
    }

    // Nearest hotspot
    let best: SurauHotspot | null = null;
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
      const label = best.getLabel ? best.getLabel() : best.label;
      this.promptText.setText(`[E] ${label}`);
      this.promptBg.setSize(Math.round(this.promptText.width + 14), 18);
      const px = Math.round(Phaser.Math.Clamp(best.x, 86, ROOM_W - 86));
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
    if (this.busy || !canSleepAtSurau(gameState).allowed) return;
    this.busy = true;
    audioEngine.sfxSleep();

    const prevPaddy = gameState.paddyState;
    this.cameras.main.fadeOut(450, 8, 10, 26);

    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.sleepBanner.setVisible(true);
      gameState.sleepAtSurau();

      this.time.delayedCall(650, () => {
        this.sleepBanner.setVisible(false);
        this.cameras.main.fadeIn(450, 255, 236, 195);
        this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_IN_COMPLETE, () => {
          this.busy = false;
          const nextPaddy = gameState.paddyState;
          const paddyMsg =
            nextPaddy === 'READY_TO_HARVEST'
              ? ' Padi di sawah siap panen!'
              : prevPaddy !== nextPaddy || nextPaddy === 'GROWING'
                ? ' Padi di sawah bertumbuh!'
                : '';
          this.game.events.emit(
            'ui:toast',
            `Hari ${gameState.day} - PAGI! Stamina 100% & tersimpan.${paddyMsg}`,
            '#ffe082'
          );
        });
      });
    });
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
