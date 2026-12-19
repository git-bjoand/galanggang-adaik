import Phaser from 'phaser';

export interface MinigameResultRow {
  label: string;
  value: string;
}

export interface MinigameResultCardOptions {
  won: boolean;
  title: string;
  rows: MinigameResultRow[];
  promptText: string;
  viewWidth?: number;
  viewHeight?: number;
}

/**
 * Renders a neatly aligned two-column result overlay card for mini-games
 * so labels, colons, and values line up cleanly regardless of string length.
 */
export function renderMinigameResultCard(
  scene: Phaser.Scene,
  opts: MinigameResultCardOptions
): Phaser.GameObjects.Container {
  const viewW = opts.viewWidth ?? 640;
  const viewH = opts.viewHeight ?? 360;
  const cx = Math.round(viewW / 2);
  const cy = Math.round(viewH / 2);

  const cardW = 440;
  const cardH = 236;
  const cardLeft = cx - Math.round(cardW / 2);
  const cardTop = cy - Math.round(cardH / 2);
  const accentColor = opts.won ? 0xf5c84c : 0xe05a4f;

  const container = scene.add.container(0, 0).setDepth(50);

  // Scrim
  container.add(scene.add.rectangle(cx, cy, viewW, viewH, 0x0b0705, 0.8));

  // Main card & subtle inner trim
  container.add(
    scene.add
      .rectangle(cx, cy, cardW, cardH, 0x22140d, 0.98)
      .setStrokeStyle(3, accentColor)
  );
  container.add(
    scene.add
      .rectangle(cx, cy, cardW - 10, cardH - 10, 0x000000, 0)
      .setStrokeStyle(1, 0x6f4d2e, 0.6)
  );

  // Header title
  container.add(
    scene.add
      .text(cx, cardTop + 26, opts.title, {
        fontFamily: 'monospace',
        fontSize: '18px',
        fontStyle: 'bold',
        color: opts.won ? '#ffe066' : '#ff7b72',
      })
      .setOrigin(0.5)
  );

  // Top divider
  container.add(
    scene.add.rectangle(cx, cardTop + 48, cardW - 44, 1, 0x7b5634, 0.85)
  );

  // Tabular rows area
  const rowsTop = cardTop + 60;
  const rowsBottom = cardTop + cardH - 48;
  const rowCount = Math.max(1, opts.rows.length);
  const rowStep = Math.min(28, Math.floor((rowsBottom - rowsTop) / rowCount));
  const blockH = rowCount * rowStep;
  const startY = Math.round(rowsTop + (rowsBottom - rowsTop - blockH) / 2 + rowStep / 2);

  const labelX = cardLeft + 26;
  const colonX = cardLeft + 162;
  const valueX = cardLeft + 174;
  const valueMaxW = cardW - (valueX - cardLeft) - 22;

  opts.rows.forEach((row, idx) => {
    const ry = startY + idx * rowStep;

    if (idx % 2 === 0) {
      container.add(
        scene.add
          .rectangle(cx, ry, cardW - 44, rowStep - 4, 0x2c1a11, 0.72)
          .setOrigin(0.5)
      );
    }

    container.add(
      scene.add
        .text(labelX, ry, row.label, {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#cbb694',
        })
        .setOrigin(0, 0.5)
    );

    container.add(
      scene.add
        .text(colonX, ry, ':', {
          fontFamily: 'monospace',
          fontSize: '11px',
          color: '#a88f6c',
        })
        .setOrigin(0.5)
    );

    container.add(
      scene.add
        .text(valueX, ry, row.value, {
          fontFamily: 'monospace',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#ffe082',
          wordWrap: { width: valueMaxW },
        })
        .setOrigin(0, 0.5)
    );
  });

  // Bottom divider
  container.add(
    scene.add.rectangle(cx, cardTop + cardH - 42, cardW - 44, 1, 0x7b5634, 0.85)
  );

  // Pulsing footer prompt
  const prompt = scene.add
    .text(cx, cardTop + cardH - 22, opts.promptText, {
      fontFamily: 'monospace',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#ffe066',
    })
    .setOrigin(0.5);
  container.add(prompt);

  scene.tweens.add({
    targets: prompt,
    alpha: 0.45,
    duration: 550,
    yoyo: true,
    repeat: -1,
  });

  return container;
}
