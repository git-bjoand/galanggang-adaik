import Phaser from 'phaser';
import { LANDMARKS } from '../data/outdoorLayout';
import { gameState } from '../state/GameState';
import { questState } from '../state/QuestState';
import type { PrologueDialogLine, PrologueOverlayScene } from './PrologueOverlayScene';

interface Waypoint {
  x: number;
  y: number;
  speed: number;
}

const ARRIVAL_PATH: readonly Waypoint[] = [
  { x: 814, y: -28, speed: 95 },
  { x: 814, y: 24, speed: 95 },
  { x: 836, y: 70, speed: 95 },
  { x: 824, y: 130, speed: 95 },
  { x: 788, y: 175, speed: 92 },
  { x: 744, y: 235, speed: 90 },
  { x: 738, y: 305, speed: 88 },
  { x: 724, y: 355, speed: 84 },
  { x: 694, y: 386, speed: 78 },
  { x: 600, y: 392, speed: 74 },
  { x: 512, y: 392, speed: 64 },
];

const DEPARTURE_PATH: readonly Waypoint[] = [
  { x: 600, y: 392, speed: 76 },
  { x: 694, y: 386, speed: 82 },
  { x: 724, y: 355, speed: 88 },
  { x: 738, y: 305, speed: 94 },
  { x: 744, y: 235, speed: 98 },
  { x: 788, y: 175, speed: 102 },
  { x: 824, y: 130, speed: 104 },
  { x: 836, y: 70, speed: 106 },
  { x: 814, y: 24, speed: 110 },
  { x: 814, y: -56, speed: 115 },
];

const PROLOGUE_LINES: readonly PrologueDialogLine[] = [
  {
    speaker: 'Bu Siti',
    tag: 'Ibu Rizal',
    text: 'Alhamdulillah sampai juga kita, Anduang, Datuak. Titip Rizal selama liburan panjang ini ya.',
    portraitKey: 'prolog-siti-portrait',
    side: 'right',
  },
  {
    speaker: 'Anduang Ros',
    tag: 'Nenek • Chaniago',
    text: 'Ondeh, cucu Anduang sudah sampai! Masuaklah dulu, Ijal, Anduang sudah masak gulai hangat di Rumah Gadang.',
    portraitKey: 'prolog-portrait-anduang',
    side: 'right',
  },
  {
    speaker: 'Pak Dodi',
    tag: 'Ayah Rizal',
    text: 'Zal, dengar nasihat Datuak dan Anduang baik-baik. Jangan bawa kebiasaan bandel kota ke kampung orang.',
    portraitKey: 'prolog-dodi-portrait-stern',
    side: 'right',
  },
  {
    speaker: 'Rizal',
    tag: 'Anak Rantau • Chaniago',
    text: 'Iya, Yah, Bu... aku coba adaptasi dan belajar di sini.',
    portraitKey: 'prolog-portrait-rizal-thinking',
    side: 'left',
  },
  {
    speaker: 'Datuak Rajo Mudo',
    tag: 'Inyiak Mamak • Chaniago',
    text: 'Eloklah. Di nagari ini, anak bujang tidur di Surau sebagai anak surau, belajar adat dan Kato Nan Ampek. Ingat pulang sebelum malam.',
    portraitKey: 'prolog-portrait-datuak',
    side: 'right',
  },
  {
    speaker: 'Bu Siti',
    tag: 'Ibu Rizal',
    text: 'Ayah dan Ibu langsung balik ke kota dulu sebelum jalanan makin ramai. Jaga diri dan sopan santun ya, Nak!',
    portraitKey: 'prolog-siti-portrait',
    side: 'right',
  },
];

export function shouldRunPrologue(): boolean {
  if (gameState.getQuestFlag('prologue_seen') === true) {
    return false;
  }
  // Never hijack existing progressed saves from before prologue was added.
  if (gameState.day > 1 || questState.completedMainQuestIds.length > 0) {
    gameState.setQuestFlag('prologue_seen', true);
    return false;
  }
  return true;
}

export class PrologueController {
  private scene: Phaser.Scene;
  private realPlayer: Phaser.Physics.Arcade.Sprite;
  private onDone: () => void;

  private active = false;
  private finishing = false;

  private actors: Phaser.GameObjects.GameObject[] = [];
  private timers: Phaser.Time.TimerEvent[] = [];
  private tweens: Phaser.Tweens.Tween[] = [];

  private car!: Phaser.GameObjects.Sprite;
  private rizalActor!: Phaser.GameObjects.Sprite;
  private dodiActor!: Phaser.GameObjects.Sprite;
  private sitiActor!: Phaser.GameObjects.Sprite;
  private anduangActor!: Phaser.GameObjects.Sprite;
  private datuakActor!: Phaser.GameObjects.Sprite;

  private overlay: PrologueOverlayScene | null = null;
  private overlayReadyHandler: (() => void) | null = null;

  private onSetEldersHidden: (hidden: boolean) => void;

  constructor(
    scene: Phaser.Scene,
    realPlayer: Phaser.Physics.Arcade.Sprite,
    onSetEldersHidden: (hidden: boolean) => void,
    onDone: () => void
  ) {
    this.scene = scene;
    this.realPlayer = realPlayer;
    this.onSetEldersHidden = onSetEldersHidden;
    this.onDone = onDone;
  }

  public get isActive(): boolean {
    return this.active;
  }

  public start(): void {
    if (this.active) return;
    this.active = true;
    this.finishing = false;

    this.scene.registry.set('prologueActive', true);
    this.scene.game.events.emit('ui:set-hud-visible', false);
    if (this.scene.scene.isActive('UIScene')) {
      this.scene.scene.setVisible(false, 'UIScene');
    }
    this.onSetEldersHidden(true);
    this.realPlayer.setVisible(false);

    this.overlayReadyHandler = () => {
      if (!this.active || this.finishing) return;
      this.overlay = this.scene.scene.get('PrologueOverlayScene') as PrologueOverlayScene;
      this.overlay.setSkipHandler(() => this.finish(true));
      this.beginSequence();
    };
    this.scene.game.events.once('prologue:overlay-ready', this.overlayReadyHandler);
    this.scene.scene.launch('PrologueOverlayScene');
    this.scene.scene.bringToTop('PrologueOverlayScene');
  }

  private schedule(delayMs: number, fn: () => void): void {
    const t = this.scene.time.delayedCall(delayMs, () => {
      if (this.active && !this.finishing) fn();
    });
    this.timers.push(t);
  }

  private trackTween(cfg: Phaser.Types.Tweens.TweenBuilderConfig): Phaser.Tweens.Tween {
    const tw = this.scene.tweens.add(cfg);
    this.tweens.push(tw);
    return tw;
  }

  private beginSequence(): void {
    const ov = this.overlay;
    if (!ov) return;

    // Position camera over north entry road before revealing
    const cam = this.scene.cameras.main;
    cam.stopFollow();
    cam.setZoom(2.15);
    cam.centerOn(800, 120);

    // Prepare car & hidden actors
    this.car = this.scene.add
      .sprite(ARRIVAL_PATH[0].x, ARRIVAL_PATH[0].y, 'prolog-sedan', 0)
      .setOrigin(0.5, 0.72)
      .setScale(0.84)
      .setDepth(ARRIVAL_PATH[0].y);
    this.car.play('prolog-sedan-down');
    this.actors.push(this.car);

    this.rizalActor = this.spawnActor('rizal', 504, 366, 'down', false);
    this.dodiActor = this.spawnActor('prolog-dodi', 478, 366, 'down', false);
    this.sitiActor = this.spawnActor('prolog-siti', 530, 366, 'down', false);
    this.anduangActor = this.spawnActor('anduang_ros', 484, 250, 'down', false);
    this.datuakActor = this.spawnActor('datuak_rajo_mudo', 524, 250, 'down', false);

    // Card 1: Background in Jakarta
    ov.showNarrationCard(
      'PROLOG — NAGARI MINANG',
      'Jakarta, akhir semester.\nSetelah masalah pergaulan di sekolah, Ayah dan Ibu memutuskan mengirimku pulang ke kampung halaman.',
      () => {
        if (!this.active || this.finishing) return;
        // Card 2: Arrival premise
        ov.showNarrationCard(
          'HARI KE-1 • PAGI',
          'Tujuan kami: Nagari Minang.\nBelajar adat dan hidup sebagai anak surau bersama Anduang Ros dan Datuak Rajo Mudo.',
          () => {
            if (!this.active || this.finishing) return;
            this.playCarArrival();
          }
        );
      }
    );
  }

  private spawnActor(
    key: string,
    x: number,
    y: number,
    facing: 'down' | 'up' | 'left' | 'right',
    visible: boolean
  ): Phaser.GameObjects.Sprite {
    const sp = this.scene.add
      .sprite(x, y, key, 0)
      .setOrigin(0.5, 1)
      .setDepth(y)
      .setVisible(visible);
    const idleKey = `${key}-idle-${facing}`;
    if (this.scene.anims.exists(idleKey)) {
      sp.play(idleKey);
    }
    this.actors.push(sp);
    return sp;
  }

  private driveAlongPath(
    path: readonly Waypoint[],
    startIdx: number,
    onDone: () => void,
    followCam = true
  ): void {
    if (!this.active || this.finishing) return;
    if (startIdx >= path.length) {
      onDone();
      return;
    }

    const wp = path[startIdx];
    const dx = wp.x - this.car.x;
    const dy = wp.y - this.car.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) {
      this.driveAlongPath(path, startIdx + 1, onDone, followCam);
      return;
    }

    const dir: 'down' | 'up' | 'left' | 'right' =
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? 'right'
          : 'left'
        : dy > 0
          ? 'down'
          : 'up';
    const animKey = `prolog-sedan-${dir}`;
    if (this.car.anims.currentAnim?.key !== animKey) {
      this.car.play(animKey);
    }

    const duration = Math.max(120, Math.round((dist / wp.speed) * 1000));
    const cam = this.scene.cameras.main;
    if (followCam) {
      cam.startFollow(this.car, true, 0.08, 0.08);
    }

    this.trackTween({
      targets: this.car,
      x: wp.x,
      y: wp.y,
      duration,
      ease: 'Linear',
      onUpdate: () => {
        this.car.setDepth(this.car.y);
      },
      onComplete: () => {
        this.driveAlongPath(path, startIdx + 1, onDone, followCam);
      },
    });
  }

  private walkActor(
    actor: Phaser.GameObjects.Sprite,
    sheetKey: string,
    toX: number,
    toY: number,
    speed: number,
    endFacing: 'down' | 'up' | 'left' | 'right',
    onDone?: () => void
  ): void {
    const dx = toX - actor.x;
    const dy = toY - actor.y;
    const dist = Math.hypot(dx, dy);
    const dir: 'down' | 'up' | 'left' | 'right' =
      Math.abs(dx) > Math.abs(dy)
        ? dx > 0
          ? 'right'
          : 'left'
        : dy > 0
          ? 'down'
          : 'up';
    const walkKey = `${sheetKey}-walk-${dir}`;
    if (this.scene.anims.exists(walkKey)) {
      actor.play(walkKey, true);
    }
    const duration = Math.max(150, Math.round((dist / speed) * 1000));
    this.trackTween({
      targets: actor,
      x: toX,
      y: toY,
      duration,
      ease: 'Linear',
      onUpdate: () => {
        actor.setDepth(actor.y);
      },
      onComplete: () => {
        const idleKey = `${sheetKey}-idle-${endFacing}`;
        if (this.scene.anims.exists(idleKey)) {
          actor.play(idleKey);
        }
        onDone?.();
      },
    });
  }

  private playCarArrival(): void {
    const ov = this.overlay;
    if (!ov) return;

    ov.fadeToWorld(700, () => {
      if (!this.active || this.finishing) return;
      ov.showCaption('Nagari Minang — Jalan Masuk Utara');
      this.driveAlongPath(
        ARRIVAL_PATH,
        1,
        () => {
          ov.hideCaption();
          this.car.anims.stop();
          this.playExitCarAndGreet();
        },
        true
      );
    });
  }

  private playExitCarAndGreet(): void {
    const cam = this.scene.cameras.main;
    cam.stopFollow();
    this.trackTween({
      targets: cam,
      scrollX: 504 - cam.width / 2,
      scrollY: 312 - cam.height / 2,
      duration: 600,
      ease: 'Quad.easeOut',
    });

    this.schedule(350, () => {
      // Family steps out north of the car
      this.rizalActor.setPosition(504, 366).setVisible(true).setDepth(366);
      this.dodiActor.setPosition(474, 368).setVisible(true).setDepth(368);
      this.sitiActor.setPosition(534, 368).setVisible(true).setDepth(368);

      // Elders step out from Rumah Gadang stairs
      this.anduangActor.setPosition(486, 242).setVisible(true).setDepth(242);
      this.datuakActor.setPosition(522, 242).setVisible(true).setDepth(242);

      this.walkActor(this.anduangActor, 'anduang_ros', 484, 276, 48, 'down');
      this.walkActor(this.datuakActor, 'datuak_rajo_mudo', 524, 276, 48, 'down');

      this.walkActor(this.dodiActor, 'prolog-dodi', 476, 316, 56, 'up');
      this.walkActor(this.sitiActor, 'prolog-siti', 532, 316, 56, 'up');
      this.walkActor(this.rizalActor, 'rizal', 504, 320, 56, 'up', () => {
        this.schedule(250, () => this.playDialogLine(0));
      });
    });
  }

  private playDialogLine(idx: number): void {
    const ov = this.overlay;
    if (!ov || !this.active || this.finishing) return;

    if (idx >= PROLOGUE_LINES.length) {
      ov.hideDialog();
      this.playParentsDeparture();
      return;
    }

    ov.showDialogLine(PROLOGUE_LINES[idx], () => {
      this.playDialogLine(idx + 1);
    });
  }

  private playParentsDeparture(): void {
    const ov = this.overlay;
    if (!ov) return;

    // Parents walk back to car; Rizal watches
    this.walkActor(this.dodiActor, 'prolog-dodi', 478, 368, 58, 'down', () => {
      this.dodiActor.setVisible(false);
    });
    this.walkActor(this.sitiActor, 'prolog-siti', 530, 368, 58, 'down', () => {
      this.sitiActor.setVisible(false);
      this.schedule(280, () => {
        ov.showCaption('Pak Dodi & Bu Siti kembali ke kota...');
        this.driveAlongPath(
          DEPARTURE_PATH,
          0,
          () => {
            ov.hideCaption();
            this.finish(false);
          },
          true
        );
      });
    });
  }

  public finish(skipped: boolean): void {
    if (this.finishing) return;
    this.finishing = true;
    this.active = false;

    if (this.overlayReadyHandler) {
      this.scene.game.events.off('prologue:overlay-ready', this.overlayReadyHandler);
      this.overlayReadyHandler = null;
    }

    for (const t of this.timers) t.remove(false);
    this.timers = [];
    for (const tw of this.tweens) tw.stop();
    this.tweens = [];

    for (const a of this.actors) {
      a.destroy();
    }
    this.actors = [];

    if (this.scene.scene.isActive('PrologueOverlayScene')) {
      this.scene.scene.stop('PrologueOverlayScene');
    }
    this.overlay = null;

    // Place player cleanly at defaultSpawn facing up toward Rumah Gadang
    this.realPlayer
      .setPosition(LANDMARKS.defaultSpawn.x, LANDMARKS.defaultSpawn.y)
      .setVisible(true);
    this.realPlayer.setDepth(this.realPlayer.y);
    const body = this.realPlayer.body as Phaser.Physics.Arcade.Body | undefined;
    body?.setVelocity(0, 0);

    const cam = this.scene.cameras.main;
    cam.setZoom(2);
    cam.startFollow(this.realPlayer, true, 0.14, 0.14);
    cam.fadeIn(350, 12, 10, 8);

    gameState.setQuestFlag('prologue_seen', true);
    this.onSetEldersHidden(false);
    this.scene.registry.set('prologueActive', false);
    if (this.scene.scene.isActive('UIScene')) {
      this.scene.scene.setVisible(true, 'UIScene');
      this.scene.scene.bringToTop('UIScene');
    }
    this.scene.game.events.emit('ui:set-hud-visible', true);
    this.scene.game.events.emit(
      'ui:toast',
      skipped
        ? 'Prolog dilewati. Temui Datuak & Anduang di Rumah Gadang!'
        : 'Hari 1: Temui Datuak Rajo Mudo dan Anduang Ros di Rumah Gadang!',
      '#ffe082'
    );

    this.onDone();
  }

  public destroy(): void {
    if (this.overlayReadyHandler) {
      this.scene.game.events.off('prologue:overlay-ready', this.overlayReadyHandler);
      this.overlayReadyHandler = null;
    }
    for (const t of this.timers) t.remove(false);
    this.timers = [];
    for (const tw of this.tweens) tw.stop();
    this.tweens = [];
    for (const a of this.actors) a.destroy();
    this.actors = [];
    if (this.scene.scene.isActive('PrologueOverlayScene')) {
      this.scene.scene.stop('PrologueOverlayScene');
    }
    this.onSetEldersHidden(false);
    this.scene.registry.set('prologueActive', false);
    if (this.scene.scene.isActive('UIScene')) {
      this.scene.scene.setVisible(true, 'UIScene');
    }
    this.active = false;
  }
}
