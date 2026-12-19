export interface DayAtmosphereState {
  color: number;
  alpha: number;
  lanternAlpha: number;
  fireflyAlpha: number;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export function lerpRgbColor(c1: number, c2: number, t: number): number {
  const k = clamp01(t);
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return (r << 16) | (g << 8) | b;
}

/**
 * Pure function mapping minuteOfDay (360..1440) to canvas atmosphere overlay color & ambient lights.
 * - PAGI (06:00-10:59): warm orange -> golden yellow sunrise fading gently into daylight
 * - SIANG (11:00-14:59): bright clear daylight
 * - SORE (15:00-18:29): amber/orange golden hour + lanterns turning on
 * - MALAM (18:30-24:00): sunset orange shifting into deep indigo night + lanterns & fireflies
 */
export function getDayAtmosphere(minuteOfDay: number): DayAtmosphereState {
  const m = Math.max(360, Math.min(1440, minuteOfDay));

  if (m < 8 * 60 + 30) {
    const t = clamp01((m - 360) / 150);
    return {
      color: lerpRgbColor(0xff9e3d, 0xffd966, t),
      alpha: 0.16 - 0.07 * t,
      lanternAlpha: 0.12 * (1 - t),
      fireflyAlpha: 0,
    };
  }

  if (m < 11 * 60) {
    const t = clamp01((m - 510) / 150);
    return {
      color: lerpRgbColor(0xffd966, 0xfff4c2, t),
      alpha: 0.09 - 0.07 * t,
      lanternAlpha: 0,
      fireflyAlpha: 0,
    };
  }

  if (m < 15 * 60) {
    const t = clamp01((m - 660) / 240);
    return {
      color: 0xfff8dc,
      alpha: 0.02 * (1 - Math.abs(t - 0.5) * 2),
      lanternAlpha: 0,
      fireflyAlpha: 0,
    };
  }

  if (m < 18 * 60 + 30) {
    const t = clamp01((m - 900) / 210);
    return {
      color: lerpRgbColor(0xffa940, 0xff7024, t),
      alpha: 0.03 + 0.19 * t,
      lanternAlpha: 0.44 * t,
      fireflyAlpha: 0.58 * t,
    };
  }

  if (m < 20 * 60) {
    const t = clamp01((m - 1110) / 90);
    return {
      color: lerpRgbColor(0xff7024, 0x141b44, t),
      alpha: 0.22 + 0.16 * t,
      lanternAlpha: 0.44 + 0.34 * t,
      fireflyAlpha: 0.58 + 0.37 * t,
    };
  }

  return {
    color: 0x141b44,
    alpha: 0.38,
    lanternAlpha: 0.78,
    fireflyAlpha: 0.95,
  };
}
