import Phaser from 'phaser';

type DrawFn = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

function makeTex(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: DrawFn,
): void {
  if (scene.textures.exists(key)) return;
  const canvasTex = scene.textures.createCanvas(key, w, h);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  canvasTex.refresh();
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

function hash2d(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

interface NpcStyle {
  skinHi: string;
  skinMid: string;
  skinShade: string;
  skinLine: string;
  hairDark: string;
  hairMid: string;
  hairHi: string;
  shirtDark: string;
  shirtMid: string;
  shirtHi: string;
  trim: string;
  pantsDark: string;
  pantsMid: string;
  pantsHi: string;
  hat: 'tangkuluak' | 'deta' | 'straw' | 'selendang' | 'none';
  hatDark: string;
  hatMid: string;
  hatHi: string;
  hatTrim?: string;
  sashDark?: string;
  sashMid?: string;
  apron?: string;
  sarung?: boolean;
  beard?: boolean;
}

/**
 * Draws a refined 32x48 pixel-art NPC bottom-aligned at y=47 matching Rizal's exact
 * proportions (~16px torso, organic rounded chin/hair, warm dark-brown outlines, soft shading).
 */
function drawNpcSprite(ctx: CanvasRenderingContext2D, s: NpcStyle): void {
  const line = '#2b1e16';

  // Soft elliptical ground shadow (feet bottom at y=46..47)
  px(ctx, 10, 45, 12, 2, 'rgba(32,20,14,0.22)');
  px(ctx, 11, 46, 10, 1, 'rgba(32,20,14,0.32)');

  // Feet & sandals (bottom-aligned at y=46)
  px(ctx, 11, 44, 4, 2, '#4a3022');
  px(ctx, 17, 44, 4, 2, '#4a3022');
  px(ctx, 12, 43, 3, 2, s.skinMid);
  px(ctx, 17, 43, 3, 2, s.skinMid);
  px(ctx, 11, 45, 4, 1, '#2d3b52');
  px(ctx, 17, 45, 4, 1, '#2d3b52');

  // Lower body: Sarung/skirt OR trousers
  if (s.sarung) {
    px(ctx, 10, 33, 12, 11, s.pantsDark);
    px(ctx, 11, 34, 10, 9, s.pantsMid);
    px(ctx, 12, 34, 3, 9, s.pantsHi);
    px(ctx, 18, 34, 2, 9, s.pantsDark);
    // Songket border hem
    px(ctx, 11, 41, 10, 2, s.trim);
    px(ctx, 11, 42, 10, 1, s.pantsDark);
  } else {
    // Left & right legs with subtle natural separation
    px(ctx, 10, 33, 12, 4, s.pantsDark);
    px(ctx, 11, 33, 10, 3, s.pantsMid);
    px(ctx, 11, 36, 4, 8, s.pantsDark);
    px(ctx, 17, 36, 4, 8, s.pantsDark);
    px(ctx, 12, 36, 2, 7, s.pantsMid);
    px(ctx, 18, 36, 2, 7, s.pantsMid);
    px(ctx, 12, 37, 1, 5, s.pantsHi);
    px(ctx, 18, 37, 1, 5, s.pantsHi);
  }

  // Waist belt / kain accent
  px(ctx, 10, 32, 12, 2, s.trim);

  // Torso with organic rounded shoulders (y=21..32, matching Rizal's x=8..23)
  px(ctx, 10, 20, 12, 1, s.shirtDark);
  px(ctx, 8, 21, 16, 2, s.shirtDark);
  px(ctx, 9, 21, 14, 11, s.shirtMid);
  px(ctx, 10, 22, 12, 10, s.shirtMid);
  // Subtle directional light (left-top warm highlight, right shade)
  px(ctx, 10, 22, 4, 8, s.shirtHi);
  px(ctx, 19, 22, 3, 10, s.shirtDark);
  px(ctx, 9, 31, 14, 1, s.shirtDark);

  // Front placket / gold trim
  px(ctx, 15, 21, 2, 11, s.trim);

  // Optional apron (e.g. Uni Lapau)
  if (s.apron) {
    px(ctx, 11, 31, 10, 8, s.apron);
    px(ctx, 12, 32, 8, 6, s.trim);
    px(ctx, 13, 33, 6, 4, s.apron);
  }

  // Optional diagonal Songket sash (matching Rizal's sash angle)
  if (s.sashDark && s.sashMid) {
    for (let i = 0; i < 10; i++) {
      px(ctx, 10 + i, 21 + i, 3, 2, i % 2 === 0 ? s.sashDark : s.sashMid);
    }
  }

  // Sleeves & slender arms with warm terracotta outlines (no pure black!)
  // Left arm
  px(ctx, 7, 22, 3, 5, s.shirtDark);
  px(ctx, 8, 22, 2, 4, s.shirtHi);
  px(ctx, 7, 27, 3, 7, s.skinLine);
  px(ctx, 8, 27, 1, 6, s.skinHi);
  px(ctx, 9, 27, 1, 6, s.skinMid);
  // Right arm
  px(ctx, 22, 22, 3, 5, s.shirtDark);
  px(ctx, 22, 22, 2, 4, s.shirtMid);
  px(ctx, 22, 27, 3, 7, s.skinLine);
  px(ctx, 22, 27, 1, 6, s.skinMid);
  px(ctx, 23, 27, 1, 6, s.skinShade);

  // Neck & collar shadow
  px(ctx, 13, 19, 6, 3, s.skinShade);
  px(ctx, 14, 20, 4, 2, s.skinMid);

  // Organic rounded Head (y=9..19, tapered chin like Rizal!)
  px(ctx, 10, 10, 12, 7, s.skinLine);
  px(ctx, 11, 10, 10, 8, s.skinMid);
  px(ctx, 12, 18, 8, 1, s.skinShade);
  px(ctx, 13, 19, 6, 1, s.skinLine);
  // Cheeks & forehead highlight
  px(ctx, 12, 11, 8, 6, s.skinHi);
  px(ctx, 12, 17, 8, 1, s.skinMid);
  // Subtle ears
  px(ctx, 9, 13, 1, 3, s.skinLine);
  px(ctx, 10, 13, 1, 2, s.skinMid);
  px(ctx, 22, 13, 1, 3, s.skinLine);
  px(ctx, 21, 13, 1, 2, s.skinShade);

  // Expressive eyes (warm dark-brown + subtle white glint, matching Rizal)
  px(ctx, 12, 13, 2, 2, '#3b241c');
  px(ctx, 18, 13, 2, 2, '#3b241c');
  px(ctx, 12, 14, 1, 1, '#f4ede4');
  px(ctx, 18, 14, 1, 1, '#f4ede4');
  // Subtle nose & gentle smile
  px(ctx, 15, 16, 2, 1, s.skinShade);

  if (s.beard) {
    px(ctx, 12, 17, 8, 2, '#dcdcdc');
    px(ctx, 13, 19, 6, 2, '#b8b8b8');
    px(ctx, 14, 18, 4, 1, '#f0f0f0');
  }

  // Organic hair base
  px(ctx, 10, 8, 12, 4, s.hairDark);
  px(ctx, 11, 7, 10, 4, s.hairMid);
  px(ctx, 12, 8, 6, 2, s.hairHi);
  px(ctx, 9, 10, 2, 4, s.hairDark);
  px(ctx, 21, 10, 2, 4, s.hairDark);
  // Bangs framing forehead
  px(ctx, 11, 11, 2, 1, s.hairDark);
  px(ctx, 15, 11, 2, 1, s.hairDark);
  px(ctx, 19, 11, 2, 1, s.hairDark);

  // Minang Headwear (warm dark-brown outline #2b1e16, organic pixel shapes)
  if (s.hat === 'tangkuluak') {
    // Graceful horned Minang Tangkuluak Tanduak
    px(ctx, 6, 5, 4, 4, line);
    px(ctx, 22, 5, 4, 4, line);
    px(ctx, 8, 6, 16, 5, line);
    px(ctx, 7, 6, 3, 3, s.hatMid);
    px(ctx, 22, 6, 3, 3, s.hatMid);
    px(ctx, 9, 7, 14, 3, s.hatMid);
    px(ctx, 10, 7, 12, 1, s.hatHi);
    px(ctx, 10, 9, 12, 1, s.hatTrim ?? '#f4c542');
    // Subtle horn tips curving upward
    px(ctx, 5, 3, 2, 3, line);
    px(ctx, 6, 4, 1, 2, s.hatHi);
    px(ctx, 25, 3, 2, 3, line);
    px(ctx, 25, 4, 1, 2, s.hatHi);
  } else if (s.hat === 'deta') {
    // Pleated Minang Deta / Saluak headband
    px(ctx, 9, 6, 14, 5, line);
    px(ctx, 10, 7, 12, 3, s.hatMid);
    px(ctx, 11, 7, 8, 1, s.hatHi);
    px(ctx, 10, 9, 12, 1, s.hatTrim ?? '#f2c14e');
    // Asymmetric folded peak on right
    px(ctx, 19, 4, 4, 3, line);
    px(ctx, 20, 5, 2, 2, s.hatHi);
  } else if (s.hat === 'straw') {
    // Conical woven farmer Tuduang hat
    px(ctx, 6, 8, 20, 3, line);
    px(ctx, 9, 6, 14, 3, line);
    px(ctx, 12, 4, 8, 2, line);
    px(ctx, 7, 9, 18, 1, s.hatMid);
    px(ctx, 10, 7, 12, 2, s.hatHi);
    px(ctx, 13, 5, 6, 2, s.hatHi);
    px(ctx, 10, 8, 12, 1, s.hatTrim ?? '#a82820');
  } else if (s.hat === 'selendang') {
    // Draped Minang headscarf / Selendang (for Uni Lapau)
    px(ctx, 9, 7, 14, 5, line);
    px(ctx, 10, 8, 12, 3, s.hatMid);
    px(ctx, 11, 8, 8, 1, s.hatHi);
    px(ctx, 10, 10, 12, 1, s.hatTrim ?? '#f2c14e');
    // Soft draped sides framing face down to shoulders
    px(ctx, 8, 10, 2, 11, s.hatDark);
    px(ctx, 9, 11, 1, 9, s.hatMid);
    px(ctx, 22, 10, 2, 11, s.hatDark);
    px(ctx, 22, 11, 1, 9, s.hatMid);
  } else {
    // Organic spiky/wavy hair tuft (matching Rizal's top hair silhouette)
    px(ctx, 11, 5, 3, 2, s.hairDark);
    px(ctx, 15, 4, 4, 3, s.hairDark);
    px(ctx, 19, 6, 3, 2, s.hairDark);
    px(ctx, 12, 6, 7, 2, s.hairMid);
    px(ctx, 13, 6, 4, 1, s.hairHi);
  }
}

function generateNpcs(scene: Phaser.Scene): void {
  makeTex(scene, 'npc-tari', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#f4c496',
      skinMid: '#e2a374',
      skinShade: '#bd7a54',
      skinLine: '#844632',
      hairDark: '#261816',
      hairMid: '#3d2622',
      hairHi: '#593932',
      shirtDark: '#6e141a',
      shirtMid: '#a81e24',
      shirtHi: '#cf3438',
      trim: '#f2c14e',
      pantsDark: '#471016',
      pantsMid: '#6e1922',
      pantsHi: '#8f2430',
      hat: 'tangkuluak',
      hatDark: '#6e141a',
      hatMid: '#b52026',
      hatHi: '#d9383c',
      hatTrim: '#ffd45c',
      sashDark: '#b8861e',
      sashMid: '#f2c14e',
      sarung: true,
    }),
  );

  makeTex(scene, 'npc-sipak', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#f0b886',
      skinMid: '#d99564',
      skinShade: '#b06d44',
      skinLine: '#7d402c',
      hairDark: '#291a14',
      hairMid: '#452b20',
      hairHi: '#613e2e',
      shirtDark: '#1c4f4e',
      shirtMid: '#2b7a78',
      shirtHi: '#42a39e',
      trim: '#f2c14e',
      pantsDark: '#1f2228',
      pantsMid: '#2f343d',
      pantsHi: '#434a57',
      hat: 'deta',
      hatDark: '#751c16',
      hatMid: '#b52e24',
      hatHi: '#d64538',
      hatTrim: '#f4d35e',
      sashDark: '#732028',
      sashMid: '#a83440',
    }),
  );

  makeTex(scene, 'npc-pacu', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#e8ad7a',
      skinMid: '#cf8958',
      skinShade: '#a6623a',
      skinLine: '#733b24',
      hairDark: '#241814',
      hairMid: '#3a261e',
      hairHi: '#52362a',
      shirtDark: '#5c3a1e',
      shirtMid: '#8a582e',
      shirtHi: '#ad723e',
      trim: '#e0b048',
      pantsDark: '#2b221a',
      pantsMid: '#423428',
      pantsHi: '#594738',
      hat: 'straw',
      hatDark: '#967232',
      hatMid: '#cfa34e',
      hatHi: '#ebd07c',
      hatTrim: '#a82820',
    }),
  );

  makeTex(scene, 'npc-landik', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#f4c08e',
      skinMid: '#df9c6c',
      skinShade: '#b87248',
      skinLine: '#80422d',
      hairDark: '#261714',
      hairMid: '#452922',
      hairHi: '#663e34',
      shirtDark: '#995c14',
      shirtMid: '#d48620',
      shirtHi: '#f0a63a',
      trim: '#b0241c',
      pantsDark: '#1e2838',
      pantsMid: '#2d3d54',
      pantsHi: '#415775',
      hat: 'none',
      hatDark: '#261714',
      hatMid: '#452922',
      hatHi: '#663e34',
      sashDark: '#851b18',
      sashMid: '#c43228',
    }),
  );

  makeTex(scene, 'npc-silek', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#e6ae7e',
      skinMid: '#cc8c5c',
      skinShade: '#a3653e',
      skinLine: '#703d26',
      hairDark: '#7a7a80',
      hairMid: '#b5b5bd',
      hairHi: '#dcdce3',
      shirtDark: '#18181f',
      shirtMid: '#292933',
      shirtHi: '#3d3d4a',
      trim: '#e5b842',
      pantsDark: '#14141a',
      pantsMid: '#22222b',
      pantsHi: '#323240',
      hat: 'deta',
      hatDark: '#18181f',
      hatMid: '#2c2c38',
      hatHi: '#454556',
      hatTrim: '#f2c14e',
      sashDark: '#7d1816',
      sashMid: '#b52822',
      beard: true,
    }),
  );

  makeTex(scene, 'npc-lapau', 32, 48, (ctx) =>
    drawNpcSprite(ctx, {
      skinHi: '#f2be8e',
      skinMid: '#dc9a6b',
      skinShade: '#b57148',
      skinLine: '#7d412d',
      hairDark: '#2a1e1a',
      hairMid: '#423029',
      hairHi: '#5c443a',
      shirtDark: '#b5a388',
      shirtMid: '#e8dbc4',
      shirtHi: '#faf2e3',
      trim: '#d99e36',
      pantsDark: '#4f1e18',
      pantsMid: '#7d3226',
      pantsHi: '#a14635',
      hat: 'selendang',
      hatDark: '#6e201a',
      hatMid: '#a33226',
      hatHi: '#c94938',
      hatTrim: '#f2c14e',
      apron: '#6b291e',
      sarung: true,
    }),
  );

  // Rizal wearing Minang Penghulu/Saluak & Songket adat attire (64x64)
  makeTex(scene, 'rizal-adat-preview', 64, 64, (ctx) => {
    px(ctx, 4, 4, 56, 56, '#2b1812');
    px(ctx, 6, 6, 52, 52, '#47251b');
    px(ctx, 8, 8, 48, 48, '#5c3120');
    px(ctx, 4, 4, 56, 2, '#f2c14e');
    px(ctx, 4, 58, 56, 2, '#f2c14e');
    px(ctx, 4, 4, 2, 56, '#f2c14e');
    px(ctx, 58, 4, 2, 56, '#f2c14e');

    px(ctx, 18, 54, 28, 4, 'rgba(0,0,0,0.4)');
    px(ctx, 22, 44, 8, 11, '#1c1b22');
    px(ctx, 34, 44, 8, 11, '#1c1b22');
    px(ctx, 19, 36, 26, 10, '#8f181c');
    for (let x = 20; x < 44; x += 4) {
      px(ctx, x, 37, 2, 8, '#f4c542');
      px(ctx, x + 2, 40, 2, 2, '#f4c542');
    }
    px(ctx, 16, 23, 32, 15, '#201e26');
    px(ctx, 16, 23, 32, 2, '#f2c14e');
    px(ctx, 29, 24, 6, 13, '#f2c14e');
    px(ctx, 30, 25, 4, 11, '#8f181c');
    for (let i = 0; i < 12; i++) {
      px(ctx, 20 + i, 24 + i, 4, 2, '#c82820');
      px(ctx, 21 + i, 24 + i, 2, 1, '#ffd460');
    }
    px(ctx, 12, 24, 5, 12, '#201e26');
    px(ctx, 47, 24, 5, 12, '#201e26');
    px(ctx, 12, 34, 5, 2, '#f2c14e');
    px(ctx, 47, 34, 5, 2, '#f2c14e');
    px(ctx, 13, 36, 4, 3, '#e3a572');
    px(ctx, 47, 36, 4, 3, '#e3a572');

    px(ctx, 22, 12, 20, 12, '#e3a572');
    px(ctx, 22, 22, 20, 2, '#c48454');
    px(ctx, 26, 16, 3, 3, '#2b1e16');
    px(ctx, 35, 16, 3, 3, '#2b1e16');
    px(ctx, 27, 16, 1, 1, '#ffffff');
    px(ctx, 36, 16, 1, 1, '#ffffff');
    px(ctx, 29, 20, 6, 2, '#7d402c');

    px(ctx, 19, 6, 26, 8, '#242028');
    px(ctx, 21, 8, 22, 2, '#f4c542');
    px(ctx, 20, 11, 24, 2, '#a81e22');
    px(ctx, 23, 5, 18, 2, '#d4af37');
  });
}

function generateIcons(scene: Phaser.Scene): void {
  makeTex(scene, 'icon-cangkul', 16, 16, (ctx) => {
    for (let i = 0; i < 11; i++) {
      px(ctx, 3 + i, 12 - i, 2, 2, '#7d4b26');
      px(ctx, 3 + i, 12 - i, 1, 1, '#a86b3a');
    }
    px(ctx, 9, 2, 6, 3, '#6c757d');
    px(ctx, 11, 4, 4, 4, '#adb5bd');
    px(ctx, 13, 6, 2, 3, '#dee2e6');
  });

  makeTex(scene, 'icon-bibit', 16, 16, (ctx) => {
    px(ctx, 5, 11, 6, 3, '#8c5a2b');
    px(ctx, 6, 10, 4, 2, '#c9974c');
    px(ctx, 4, 5, 2, 6, '#3da35d');
    px(ctx, 7, 3, 2, 8, '#52b788');
    px(ctx, 10, 5, 2, 6, '#3da35d');
    px(ctx, 3, 3, 2, 3, '#74c69d');
    px(ctx, 11, 3, 2, 3, '#74c69d');
  });

  makeTex(scene, 'icon-sabit', 16, 16, (ctx) => {
    px(ctx, 3, 11, 4, 3, '#7d4b26');
    px(ctx, 5, 9, 3, 3, '#a86b3a');
    px(ctx, 6, 3, 6, 2, '#ced4da');
    px(ctx, 10, 4, 3, 5, '#adb5bd');
    px(ctx, 8, 8, 4, 2, '#dee2e6');
    px(ctx, 4, 4, 3, 2, '#e9ecef');
  });

  makeTex(scene, 'icon-gabah', 16, 16, (ctx) => {
    px(ctx, 6, 9, 4, 5, '#d4a017');
    px(ctx, 5, 10, 6, 2, '#a8201a');
    px(ctx, 4, 3, 3, 6, '#f4c542');
    px(ctx, 7, 2, 2, 7, '#ffd966');
    px(ctx, 9, 3, 3, 6, '#f4c542');
    px(ctx, 3, 5, 2, 4, '#e0a82e');
    px(ctx, 11, 5, 2, 4, '#e0a82e');
  });

  makeTex(scene, 'icon-makanan', 16, 16, (ctx) => {
    px(ctx, 2, 9, 12, 4, '#e9ecef');
    px(ctx, 3, 12, 10, 2, '#adb5bd');
    px(ctx, 4, 6, 6, 4, '#ffffff');
    px(ctx, 8, 7, 4, 3, '#6b2c1a');
    px(ctx, 9, 8, 2, 1, '#9c3f24');
    px(ctx, 4, 9, 4, 2, '#40916c');
  });

  makeTex(scene, 'icon-buku', 16, 16, (ctx) => {
    px(ctx, 3, 2, 10, 12, '#7f1d1d');
    px(ctx, 4, 3, 8, 10, '#a8201a');
    px(ctx, 3, 2, 2, 12, '#4a1010');
    px(ctx, 6, 4, 5, 2, '#f4c542');
    px(ctx, 6, 7, 5, 1, '#ffd966');
    px(ctx, 5, 12, 8, 2, '#f5ebd6');
  });
}

/**
 * Fills the inner sawah basin (184x87) with rounded transparent corners so the
 * painted earthen bund on outdoor-map.jpg frames it seamlessly without boxy edges.
 */
function fillRoundedBasin(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: string,
  ditherA: string,
  ditherB: string,
  edgeShade: string,
): void {
  const radius = 6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Corner rounding check
      const dx = x < radius ? radius - x : x >= w - radius ? x - (w - 1 - radius) : 0;
      const dy = y < radius ? radius - y : y >= h - radius ? y - (h - 1 - radius) : 0;
      if (dx > 0 && dy > 0 && dx * dx + dy * dy > radius * radius) {
        continue;
      }
      // Subtle inset bank shadow along top & left rim so it sits naturally inside the painted bund
      if (y < 3 || x < 2 || x >= w - 2 || y >= h - 2) {
        ctx.fillStyle = edgeShade;
        ctx.fillRect(x, y, 1, 1);
        continue;
      }
      const n = hash2d(x >> 1, y >> 1);
      ctx.fillStyle = n < 0.16 ? ditherA : n > 0.84 ? ditherB : baseColor;
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function generateSawahStates(scene: Phaser.Scene): void {
  const W = 184;
  const H = 87;

  makeTex(scene, 'sawah-IDLE', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#a3865c', '#8f724a', '#b3966b', 'rgba(92,68,42,0.55)');
    // Organic scattered dry soil pebbles & natural irregular cracks
    for (let i = 0; i < 38; i++) {
      const rx = 8 + Math.floor(hash2d(i, 3) * (W - 22));
      const ry = 8 + Math.floor(hash2d(i, 11) * (H - 18));
      const len = 4 + Math.floor(hash2d(i, 23) * 8);
      px(ctx, rx, ry, len, 1, '#7a5f3c');
      if (hash2d(i, 31) > 0.45) {
        px(ctx, rx + Math.floor(len * 0.6), ry + 1, 2, 2, '#7a5f3c');
      }
      px(ctx, rx + 1, ry - 1, Math.max(2, len - 2), 1, '#baa078');
    }
  });

  makeTex(scene, 'sawah-PLOWED', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#6d4a2d', '#5a3b22', '#7d5636', 'rgba(66,42,24,0.65)');
    // Organic tilled horizontal furrows
    for (let y = 8; y < H - 8; y += 9) {
      for (let x = 6; x < W - 6; x += 2) {
        const wob = hash2d(x, y) > 0.72 ? 1 : 0;
        px(ctx, x, y + wob, 2, 3, '#4f321c');
        px(ctx, x, y + 3 + wob, 2, 1, '#855c3b');
      }
    }
  });

  makeTex(scene, 'sawah-PLANTED', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#66462b', '#543720', '#755133', 'rgba(66,42,24,0.65)');
    for (let y = 10; y < H - 8; y += 13) {
      px(ctx, 8, y + 4, W - 16, 2, '#4c311c');
      for (let x = 12; x < W - 12; x += 14) {
        const jx = Math.floor(hash2d(x, y) * 3) - 1;
        px(ctx, x + jx, y, 2, 5, '#59b052');
        px(ctx, x + jx + 2, y + 1, 2, 4, '#398038');
        px(ctx, x + jx - 1, y + 2, 1, 3, '#72c968');
      }
    }
  });

  makeTex(scene, 'sawah-WATERED', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#5496b5', '#4888a8', '#64a6c4', 'rgba(54,96,118,0.55)');
    // Soft shimmering water highlights + tidy sprouts
    for (let y = 10; y < H - 8; y += 13) {
      const shX = 14 + Math.floor(hash2d(y, 7) * 55);
      px(ctx, shX, y + 5, 16, 1, 'rgba(210,242,255,0.65)');
      px(ctx, shX + 72, y + 3, 20, 1, 'rgba(210,242,255,0.55)');
      for (let x = 12; x < W - 12; x += 14) {
        const jx = Math.floor(hash2d(x, y) * 3) - 1;
        px(ctx, x + jx, y, 2, 5, '#54b868');
        px(ctx, x + jx + 2, y + 1, 2, 4, '#2d7a42');
        px(ctx, x + jx, y + 5, 4, 1, 'rgba(32,76,94,0.45)');
      }
    }
  });

  makeTex(scene, 'sawah-GROWING-1', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#4a8caa', '#3f7e9c', '#5a9cb8', 'rgba(48,88,108,0.55)');
    for (let y = 11; y < H - 8; y += 13) {
      px(ctx, 10, y + 5, W - 20, 1, 'rgba(182,228,245,0.45)');
      for (let x = 11; x < W - 12; x += 13) {
        const jx = Math.floor(hash2d(x, y) * 3) - 1;
        px(ctx, x + jx, y - 2, 2, 8, '#3d8f4a');
        px(ctx, x + jx + 2, y - 4, 2, 10, '#62bd5e');
        px(ctx, x + jx + 4, y - 1, 2, 7, '#2d6a38');
      }
    }
  });

  makeTex(scene, 'sawah-GROWING-2', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#367044', '#2c5e38', '#428250', 'rgba(34,72,42,0.55)');
    for (let y = 9; y < H - 7; y += 11) {
      for (let x = 9; x < W - 11; x += 11) {
        const jx = Math.floor(hash2d(x, y) * 3) - 1;
        px(ctx, x + jx, y - 1, 3, 9, '#2b733c');
        px(ctx, x + jx + 3, y - 3, 3, 11, '#50b355');
        px(ctx, x + jx + 6, y, 2, 8, '#77d46e');
      }
    }
  });

  makeTex(scene, 'sawah-READY_TO_HARVEST', W, H, (ctx) => {
    fillRoundedBasin(ctx, W, H, '#8f6c28', '#7d5c1e', '#a37e32', 'rgba(92,68,24,0.55)');
    for (let y = 9; y < H - 7; y += 11) {
      for (let x = 9; x < W - 11; x += 11) {
        const jx = Math.floor(hash2d(x, y) * 3) - 1;
        px(ctx, x + jx, y - 1, 3, 9, '#bd871c');
        px(ctx, x + jx + 3, y - 3, 3, 11, '#f0be4a');
        px(ctx, x + jx + 6, y, 2, 8, '#ffe07d');
      }
    }
    const sparkles = [
      [26, 20],
      [76, 40],
      [126, 24],
      [152, 58],
      [54, 64],
    ];
    for (const [sx, sy] of sparkles) {
      px(ctx, sx, sy - 3, 2, 7, '#fff7cc');
      px(ctx, sx - 3, sy, 7, 2, '#fff7cc');
    }
  });
}

function drawSingleCan(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  labelColor: string,
): void {
  px(ctx, x, y, 12, 14, '#2b1e16');
  px(ctx, x + 1, y + 1, 10, 12, '#b8c0c8');
  px(ctx, x + 2, y + 1, 3, 12, '#e2e8f0');
  px(ctx, x + 1, y + 4, 10, 6, labelColor);
  px(ctx, x + 2, y + 6, 8, 2, '#f4c542');
  px(ctx, x + 1, y + 1, 10, 2, '#868e96');
}

function generateSipakProps(scene: Phaser.Scene): void {
  makeTex(scene, 'kaleng-stack', 32, 48, (ctx) => {
    px(ctx, 5, 43, 22, 3, 'rgba(32,20,14,0.32)');
    drawSingleCan(ctx, 4, 31, '#b82520');
    drawSingleCan(ctx, 16, 31, '#2b6cb0');
    drawSingleCan(ctx, 10, 18, '#c05621');
  });

  makeTex(scene, 'kaleng-wobble', 32, 48, (ctx) => {
    px(ctx, 5, 43, 22, 3, 'rgba(32,20,14,0.32)');
    drawSingleCan(ctx, 3, 31, '#b82520');
    drawSingleCan(ctx, 17, 31, '#2b6cb0');
    drawSingleCan(ctx, 13, 16, '#c05621');
    px(ctx, 6, 14, 4, 2, '#ffd15c');
    px(ctx, 25, 20, 4, 2, '#ffd15c');
  });

  makeTex(scene, 'kaleng-fallen', 48, 32, (ctx) => {
    px(ctx, 3, 24, 42, 5, 'rgba(32,20,14,0.28)');
    px(ctx, 4, 16, 14, 10, '#2b1e16');
    px(ctx, 5, 17, 12, 8, '#b8c0c8');
    px(ctx, 8, 17, 6, 8, '#b82520');
    px(ctx, 19, 13, 12, 12, '#2b1e16');
    px(ctx, 20, 14, 10, 10, '#ced4da');
    px(ctx, 21, 17, 8, 4, '#c05621');
    px(ctx, 32, 17, 13, 9, '#2b1e16');
    px(ctx, 33, 18, 11, 7, '#b8c0c8');
    px(ctx, 36, 18, 5, 7, '#2b6cb0');
  });

  // Recognizable curved Indonesian rubber flip-flop sandal (24x16)
  makeTex(scene, 'sandal', 24, 16, (ctx) => {
    const out = '#2b1e16';
    // Curved sole outline (narrower heel on left, wider rounded toe on right)
    px(ctx, 3, 5, 7, 7, out);
    px(ctx, 9, 4, 9, 9, out);
    px(ctx, 17, 5, 4, 7, out);
    px(ctx, 20, 6, 2, 5, out);
    // White-cream foam footbed
    px(ctx, 4, 6, 6, 5, '#f2f0eb');
    px(ctx, 9, 5, 9, 7, '#faf8f5');
    px(ctx, 17, 6, 3, 5, '#faf8f5');
    px(ctx, 20, 7, 1, 3, '#e2dfd7');
    // Subtle lower sole thickness shadow
    px(ctx, 4, 10, 15, 1, '#c8d0d8');
    // Classic blue Y-shaped rubber strap & toe post
    px(ctx, 16, 7, 3, 3, '#17598a'); // toe post anchor
    px(ctx, 17, 8, 2, 1, '#3da5e0');
    px(ctx, 10, 5, 7, 2, '#1d6fa5'); // top strap wing
    px(ctx, 11, 6, 5, 1, '#4db4eb');
    px(ctx, 10, 10, 7, 2, '#1d6fa5'); // bottom strap wing
    px(ctx, 11, 10, 5, 1, '#4db4eb');
  });
}

function drawCultureFrame(
  ctx: CanvasRenderingContext2D,
  bgTop: string,
  bgBottom: string,
): void {
  px(ctx, 0, 0, 64, 64, '#2a1610');
  px(ctx, 2, 2, 60, 60, '#d4a024');
  px(ctx, 4, 4, 56, 56, '#4a2518');
  px(ctx, 6, 6, 52, 28, bgTop);
  px(ctx, 6, 34, 52, 24, bgBottom);
}

function drawPortraitBase(
  ctx: CanvasRenderingContext2D,
  opts: {
    bg: string;
    skin: string;
    coat: string;
    shirt: string;
    headwear: 'peci' | 'turban' | 'kerudung' | 'none';
    headwearColor?: string;
    glasses?: boolean;
    beard?: boolean;
    hair?: string;
  },
): void {
  drawCultureFrame(ctx, opts.bg, '#2b1f1a');
  px(ctx, 14, 42, 36, 16, opts.coat);
  px(ctx, 26, 42, 12, 16, opts.shirt);
  px(ctx, 27, 36, 10, 7, opts.skin);
  px(ctx, 21, 17, 22, 21, opts.skin);
  if (opts.hair) {
    px(ctx, 20, 15, 24, 6, opts.hair);
    px(ctx, 20, 18, 3, 9, opts.hair);
    px(ctx, 41, 18, 3, 9, opts.hair);
  }
  px(ctx, 25, 25, 3, 3, '#2b1e16');
  px(ctx, 36, 25, 3, 3, '#2b1e16');
  if (opts.glasses) {
    px(ctx, 23, 24, 7, 1, '#2b2b2b');
    px(ctx, 23, 29, 7, 1, '#2b2b2b');
    px(ctx, 23, 24, 1, 6, '#2b2b2b');
    px(ctx, 29, 24, 1, 6, '#2b2b2b');
    px(ctx, 34, 24, 7, 1, '#2b2b2b');
    px(ctx, 34, 29, 7, 1, '#2b2b2b');
    px(ctx, 34, 24, 1, 6, '#2b2b2b');
    px(ctx, 40, 24, 1, 6, '#2b2b2b');
    px(ctx, 30, 26, 4, 1, '#2b2b2b');
  }
  px(ctx, 29, 33, 6, 2, '#7d4635');
  if (opts.beard) {
    px(ctx, 23, 33, 18, 7, '#d8d8d8');
    px(ctx, 26, 38, 12, 5, '#bfbfbf');
    px(ctx, 28, 31, 8, 2, '#d8d8d8');
  }
  if (opts.headwear === 'peci') {
    px(ctx, 20, 10, 24, 9, opts.headwearColor ?? '#1a1820');
    px(ctx, 21, 11, 22, 2, '#32303c');
  } else if (opts.headwear === 'turban') {
    px(ctx, 16, 8, 32, 12, '#f4f1ea');
    px(ctx, 18, 10, 28, 3, '#ded8ca');
    px(ctx, 18, 15, 28, 2, '#d4af37');
  } else if (opts.headwear === 'kerudung') {
    const col = opts.headwearColor ?? '#8f1d21';
    px(ctx, 17, 11, 30, 10, col);
    px(ctx, 16, 17, 6, 25, col);
    px(ctx, 42, 17, 6, 25, col);
    px(ctx, 18, 13, 28, 2, '#f2c14e');
  }
}

function generateCultureArt(scene: Phaser.Scene): void {
  makeTex(scene, 'culture-pakaian_adat', 64, 64, (ctx) => {
    drawCultureFrame(ctx, '#4f1d1d', '#2b1212');
    px(ctx, 12, 12, 10, 12, '#b51f24');
    px(ctx, 42, 12, 10, 12, '#b51f24');
    px(ctx, 18, 18, 28, 10, '#a81e22');
    px(ctx, 14, 15, 36, 3, '#f4c542');
    px(ctx, 18, 30, 28, 24, '#8f181c');
    px(ctx, 28, 30, 8, 24, '#f2c14e');
    for (let y = 34; y < 52; y += 6) {
      px(ctx, 20, y, 6, 2, '#ffd966');
      px(ctx, 38, y, 6, 2, '#ffd966');
    }
  });

  makeTex(scene, 'culture-hero_hatta', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#4a3d2f',
      skin: '#e0ad80',
      coat: '#e8e4d8',
      shirt: '#ffffff',
      headwear: 'peci',
      glasses: true,
    }),
  );

  makeTex(scene, 'culture-hero_bonjol', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#3f3024',
      skin: '#d99e6e',
      coat: '#f0ece1',
      shirt: '#c9a23f',
      headwear: 'turban',
      beard: true,
    }),
  );

  makeTex(scene, 'culture-hero_rasuna', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#4a2b2b',
      skin: '#e5b388',
      coat: '#7a1c1c',
      shirt: '#f2c14e',
      headwear: 'kerudung',
      headwearColor: '#9e2a2b',
    }),
  );

  makeTex(scene, 'culture-hero_rohana', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#2f3e46',
      skin: '#e3b085',
      coat: '#3d5a80',
      shirt: '#f4e8c1',
      headwear: 'kerudung',
      headwearColor: '#5c3d2e',
    }),
  );

  makeTex(scene, 'culture-hero_agus_salim', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#3b3228',
      skin: '#dca374',
      coat: '#26262b',
      shirt: '#f8f9fa',
      headwear: 'peci',
      glasses: true,
      beard: true,
    }),
  );

  makeTex(scene, 'culture-hero_sjahrir', 64, 64, (ctx) =>
    drawPortraitBase(ctx, {
      bg: '#2d3748',
      skin: '#e2ae82',
      coat: '#1f2937',
      shirt: '#e5e7eb',
      headwear: 'none',
      hair: '#1c1816',
    }),
  );

  makeTex(scene, 'culture-carano_sirih', 64, 64, (ctx) => {
    drawCultureFrame(ctx, '#3b2416', '#21130c');
    px(ctx, 20, 48, 24, 5, '#c9931b');
    px(ctx, 26, 38, 12, 10, '#e5b842');
    px(ctx, 12, 30, 40, 9, '#f2c14e');
    px(ctx, 14, 33, 36, 3, '#c9931b');
    px(ctx, 16, 20, 32, 10, '#a8201a');
    px(ctx, 20, 14, 10, 14, '#2d8a4e');
    px(ctx, 32, 13, 12, 15, '#40a85f');
    px(ctx, 27, 17, 10, 11, '#52c46d');
  });

  makeTex(scene, 'culture-alat_musik', 64, 64, (ctx) => {
    drawCultureFrame(ctx, '#3a2218', '#22140d');
    px(ctx, 10, 34, 44, 6, '#7a3b1e');
    for (let i = 0; i < 3; i++) {
      const cx = 14 + i * 13;
      px(ctx, cx, 26, 10, 8, '#d49a24');
      px(ctx, cx + 3, 23, 4, 4, '#ffd966');
    }
    px(ctx, 12, 14, 40, 4, '#d9b25f');
    px(ctx, 22, 15, 2, 2, '#5c4018');
    px(ctx, 30, 15, 2, 2, '#5c4018');
    px(ctx, 38, 15, 2, 2, '#5c4018');
    px(ctx, 20, 44, 24, 12, '#8f241c');
    px(ctx, 18, 45, 4, 10, '#f2e8d5');
    px(ctx, 42, 45, 4, 10, '#f2e8d5');
    px(ctx, 24, 46, 16, 2, '#f2c14e');
  });

  makeTex(scene, 'culture-tonggak_tuo', 64, 64, (ctx) => {
    drawCultureFrame(ctx, '#421e14', '#26110b');
    px(ctx, 22, 8, 20, 48, '#5c2c18');
    px(ctx, 24, 8, 16, 48, '#7a3b20');
    for (let y = 12; y < 50; y += 12) {
      px(ctx, 26, y + 6, 12, 2, '#f2c14e');
      px(ctx, 28, y + 4, 8, 2, '#f2c14e');
      px(ctx, 30, y + 2, 4, 2, '#ffd966');
      px(ctx, 31, y, 2, 2, '#fff0a8');
    }
    px(ctx, 16, 52, 32, 6, '#7f8c8d');
    px(ctx, 18, 52, 28, 2, '#bdc3c7');
  });
}

function drawKabauPair(
  ctx: CanvasRenderingContext2D,
  bodyHi: string,
  bodyMid: string,
  bodyDark: string,
  jockeyShirt: string,
): void {
  const out = '#2b1e16';

  // Mud splash shadow
  px(ctx, 6, 41, 52, 5, 'rgba(42,26,14,0.42)');

  // Back buffalo (outlined + curved horns)
  px(ctx, 25, 7, 26, 14, out);
  px(ctx, 26, 8, 24, 12, bodyDark);
  px(ctx, 28, 9, 18, 4, bodyMid);
  px(ctx, 48, 6, 11, 10, out);
  px(ctx, 49, 7, 9, 8, bodyDark);
  // Back sweeping horns
  px(ctx, 51, 3, 9, 4, out);
  px(ctx, 52, 4, 7, 2, '#ece2cc');
  px(ctx, 58, 2, 3, 3, '#ece2cc');
  // Back legs
  px(ctx, 27, 20, 5, 9, out);
  px(ctx, 28, 20, 3, 8, bodyDark);
  px(ctx, 43, 20, 5, 9, out);
  px(ctx, 44, 20, 3, 8, bodyDark);

  // Wooden yoke & bamboo pacu sled
  px(ctx, 8, 26, 23, 5, out);
  px(ctx, 9, 27, 21, 3, '#9c6633');
  px(ctx, 28, 14, 4, 16, out);
  px(ctx, 29, 15, 2, 14, '#c28346');

  // Front buffalo (muscular shaded body + crisp dark-brown outline)
  px(ctx, 23, 21, 29, 16, out);
  px(ctx, 24, 22, 27, 14, bodyMid);
  px(ctx, 26, 22, 21, 5, bodyHi);
  px(ctx, 24, 31, 27, 5, bodyDark);
  // Head & muzzle
  px(ctx, 49, 19, 13, 12, out);
  px(ctx, 50, 20, 11, 10, bodyMid);
  px(ctx, 51, 20, 8, 4, bodyHi);
  px(ctx, 55, 22, 2, 2, '#f8f8f5');
  px(ctx, 56, 22, 1, 2, '#2b1e16');
  // Curved horns
  px(ctx, 50, 15, 11, 4, out);
  px(ctx, 51, 16, 9, 2, '#f2e8d2');
  px(ctx, 58, 13, 4, 4, out);
  px(ctx, 59, 14, 2, 3, '#f2e8d2');
  // Striding legs
  px(ctx, 25, 35, 6, 9, out);
  px(ctx, 26, 36, 4, 7, bodyMid);
  px(ctx, 34, 35, 6, 8, out);
  px(ctx, 35, 36, 4, 6, bodyDark);
  px(ctx, 44, 35, 6, 9, out);
  px(ctx, 45, 36, 4, 7, bodyMid);

  // Jockey standing dynamically on wooden yoke holding reins
  px(ctx, 10, 14, 10, 13, out);
  px(ctx, 11, 15, 8, 11, jockeyShirt);
  px(ctx, 11, 8, 8, 7, out);
  px(ctx, 12, 9, 6, 5, '#e2a372');
  px(ctx, 10, 6, 10, 4, out);
  px(ctx, 11, 7, 8, 2, '#b82520');
  px(ctx, 19, 18, 8, 3, out);
  px(ctx, 19, 19, 7, 1, '#e2a372');
  px(ctx, 11, 26, 4, 8, out);
  px(ctx, 12, 26, 2, 7, '#2d2b33');
  px(ctx, 15, 26, 4, 8, out);
  px(ctx, 16, 26, 2, 7, '#2d2b33');
}

function generateMinigameSprites(scene: Phaser.Scene): void {
  makeTex(scene, 'kabau-player', 64, 48, (ctx) =>
    drawKabauPair(ctx, '#68717a', '#495057', '#2f353b', '#c82820'),
  );
  makeTex(scene, 'kabau-npc1', 64, 48, (ctx) =>
    drawKabauPair(ctx, '#8c6a4f', '#6b4f3a', '#473324', '#2b7a78'),
  );
  makeTex(scene, 'kabau-npc2', 64, 48, (ctx) =>
    drawKabauPair(ctx, '#565661', '#3b3b42', '#25252b', '#d49a24'),
  );

  // Landik Kites (48x48) — crisp outlined diamonds WITHOUT static baked tail (LandikScene draws animated tail!)
  makeTex(scene, 'kite-player', 48, 48, (ctx) => {
    const out = '#2b1e16';
    for (let dy = -18; dy <= 18; dy++) {
      const half = 18 - Math.abs(dy);
      px(ctx, 24 - half, 24 + dy, half * 2, 1, out);
    }
    for (let dy = -16; dy <= 16; dy++) {
      const half = 16 - Math.abs(dy);
      const color = dy < -4 ? '#c82820' : dy < 6 ? '#f2c14e' : '#2c282e';
      px(ctx, 24 - half, 24 + dy, half * 2, 1, color);
      if (half > 3) {
        const hi = dy < -4 ? '#e04238' : dy < 6 ? '#ffe07d' : '#433d47';
        px(ctx, 24 - half + 2, 24 + dy, Math.max(1, half - 3), 1, hi);
      }
    }
    // Bamboo spine & bow cross
    px(ctx, 23, 7, 2, 34, '#f5e6c8');
    px(ctx, 8, 23, 32, 2, '#f5e6c8');
    px(ctx, 22, 22, 4, 4, '#2b1e16');
    px(ctx, 23, 23, 2, 2, '#ffd966');
  });

  makeTex(scene, 'kite-enemy', 48, 48, (ctx) => {
    const out = '#2b1e16';
    for (let dy = -18; dy <= 18; dy++) {
      const half = 18 - Math.abs(dy);
      px(ctx, 24 - half, 24 + dy, half * 2, 1, out);
    }
    for (let dy = -16; dy <= 16; dy++) {
      const half = 16 - Math.abs(dy);
      const color = dy < 0 ? '#1d6fa5' : '#4cc9f0';
      px(ctx, 24 - half, 24 + dy, half * 2, 1, color);
      if (half > 3) {
        const hi = dy < 0 ? '#328cc7' : '#80dfff';
        px(ctx, 24 - half + 2, 24 + dy, Math.max(1, half - 3), 1, hi);
      }
    }
    px(ctx, 23, 7, 2, 34, '#ffffff');
    px(ctx, 8, 23, 32, 2, '#ffffff');
    px(ctx, 22, 22, 4, 4, '#2b1e16');
    px(ctx, 23, 23, 2, 2, '#ffffff');
  });

  const drawArrow = (
    key: string,
    dir: 'left' | 'down' | 'up' | 'right',
    fill: string,
    hi: string,
  ) => {
    makeTex(scene, key, 32, 32, (ctx) => {
      ctx.save();
      ctx.translate(16, 16);
      const rot =
        dir === 'up'
          ? 0
          : dir === 'right'
            ? Math.PI / 2
            : dir === 'down'
              ? Math.PI
              : -Math.PI / 2;
      ctx.rotate(rot);
      ctx.fillStyle = '#2b1e16';
      ctx.fillRect(-5, -1, 10, 14);
      for (let i = 0; i < 12; i++) {
        ctx.fillRect(-1 - i, -13 + i, 2 + i * 2, 2);
      }
      ctx.fillStyle = fill;
      ctx.fillRect(-3, 0, 6, 11);
      for (let i = 0; i < 9; i++) {
        ctx.fillRect(-1 - i, -10 + i, 2 + i * 2, 2);
      }
      ctx.fillStyle = hi;
      ctx.fillRect(-1, -8, 2, 16);
      ctx.restore();
    });
  };

  drawArrow('arrow-left', 'left', '#e63946', '#ff99a1');
  drawArrow('arrow-down', 'down', '#2ec4b6', '#9bf6ff');
  drawArrow('arrow-up', 'up', '#52b788', '#b7e4c7');
  drawArrow('arrow-right', 'right', '#f4a261', '#ffe5b4');
}

function generateAmbientFx(scene: Phaser.Scene): void {
  makeTex(scene, 'fx-ripple', 20, 8, (ctx) => {
    px(ctx, 2, 3, 6, 1, 'rgba(235,248,255,0.85)');
    px(ctx, 4, 2, 8, 1, 'rgba(255,255,255,0.95)');
    px(ctx, 10, 3, 7, 1, 'rgba(182,230,248,0.8)');
    px(ctx, 6, 5, 8, 1, 'rgba(160,218,242,0.65)');
  });

  makeTex(scene, 'fx-splash', 12, 12, (ctx) => {
    px(ctx, 4, 5, 4, 3, 'rgba(232,246,255,0.92)');
    px(ctx, 2, 6, 8, 2, 'rgba(164,220,242,0.85)');
    px(ctx, 3, 3, 2, 2, 'rgba(255,255,255,0.95)');
    px(ctx, 7, 2, 2, 2, 'rgba(255,255,255,0.9)');
    px(ctx, 1, 4, 2, 1, 'rgba(210,238,252,0.8)');
    px(ctx, 9, 4, 2, 1, 'rgba(210,238,252,0.8)');
    px(ctx, 4, 8, 4, 2, 'rgba(128,196,228,0.65)');
  });

  makeTex(scene, 'fx-firefly', 8, 8, (ctx) => {
    px(ctx, 1, 2, 6, 4, 'rgba(255,232,120,0.28)');
    px(ctx, 2, 1, 4, 6, 'rgba(255,232,120,0.28)');
    px(ctx, 2, 2, 4, 4, 'rgba(255,242,158,0.65)');
    px(ctx, 3, 3, 2, 2, 'rgba(255,252,224,1.0)');
  });

  // Smooth continuous radial gradient lantern halo (zero concentric ring banding!)
  makeTex(scene, 'fx-lantern-glow', 48, 48, (ctx, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, w / 2);
    grad.addColorStop(0.0, 'rgba(255, 224, 145, 0.36)');
    grad.addColorStop(0.32, 'rgba(255, 186, 80, 0.17)');
    grad.addColorStop(0.68, 'rgba(255, 148, 42, 0.05)');
    grad.addColorStop(1.0, 'rgba(255, 130, 30, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
}

export function generateProceduralAssets(scene: Phaser.Scene): void {
  generateNpcs(scene);
  generateIcons(scene);
  generateSawahStates(scene);
  generateSipakProps(scene);
  generateCultureArt(scene);
  generateMinigameSprites(scene);
  generateAmbientFx(scene);
}
