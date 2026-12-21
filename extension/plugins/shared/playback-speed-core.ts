export const minSpeed = 0.25;
export const maxSpeed = 4;
const maxPresets = 8;

export function clampSpeed(value: number, fallback = 1) {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(maxSpeed, Math.max(minSpeed, Math.round(value * 100) / 100));
}

/** Reads a list such as "1, 1.25 1.5, 2" into sorted, unique speeds within the supported range. */
export function parseSpeeds(text: string) {
  const speeds = new Set<number>();
  for (const part of text.split(/[\s,;]+/)) {
    const value = Number(part.replace(/[x×]$/i, ''));
    if (part && Number.isFinite(value) && value >= minSpeed && value <= maxSpeed) speeds.add(Math.round(value * 100) / 100);
  }
  return [...speeds].sort((a, b) => a - b).slice(0, maxPresets);
}

export function formatSpeed(speed: number) {
  return `${Number(speed.toFixed(2))}×`;
}

export function sameSpeed(a: number, b: number) {
  return Math.abs(a - b) < 0.005;
}
