export const performanceModeKey = 'yr-performance-mode';

/** Removes the page flag so the document-start guard leaves every format available on the next load. */
export function clearPerformanceFlags() {
  try {
    localStorage.removeItem(performanceModeKey);
  } catch {
    // Storage can be unavailable in restricted frames.
  }
}

export interface PerformanceFlags {
  fps30: boolean;
  h264: boolean;
}

export function serializePerformanceFlags(flags: PerformanceFlags) {
  return JSON.stringify({ fps30: flags.fps30, h264: flags.h264 });
}

/** Returns undefined when the stored value is missing, malformed, or turns nothing on. */
export function parsePerformanceFlags(raw: string | null | undefined): PerformanceFlags | undefined {
  if (!raw) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return;
    const { fps30, h264 } = value as Record<string, unknown>;
    const flags = { fps30: fps30 === true, h264: h264 === true };
    return flags.fps30 || flags.h264 ? flags : undefined;
  } catch {
    return;
  }
}

/** True when a MIME type or codec string should be reported as unsupported. */
export function shouldRejectType(type: unknown, flags: PerformanceFlags, framerate?: unknown) {
  const text = typeof type === 'string' ? type : '';
  if (flags.h264 && /\bvp0?9\b|vp09\.|av01\./i.test(text)) return true;
  if (flags.fps30) {
    const fps = Number(/framerate\s*=\s*(\d+(?:\.\d+)?)/i.exec(text)?.[1] ?? framerate);
    if (fps > 30) return true;
  }
  return false;
}
