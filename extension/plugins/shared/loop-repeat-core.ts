export const minGap = 0.5;

export interface RepeatPoints {
  a?: number;
  b?: number;
}

/** The part of the video that repeats. A missing A means the start and a missing B means the end. */
export function effectiveRange(points: RepeatPoints, duration: number) {
  if (points.a === undefined && points.b === undefined) return undefined;
  const start = points.a ?? 0;
  const end = points.b ?? duration;
  return end - start >= minGap ? { start, end } : undefined;
}

/** Sets A at `time`. B is dropped if it would no longer be after A. */
export function withPointA(points: RepeatPoints, time: number): RepeatPoints {
  return { a: time, b: points.b !== undefined && points.b - time >= minGap ? points.b : undefined };
}

/** Sets B at `time`, or returns undefined when it is not far enough after A. */
export function withPointB(points: RepeatPoints, time: number): RepeatPoints | undefined {
  if (points.a !== undefined && time - points.a < minGap) return undefined;
  return { a: points.a, b: time };
}

/** True when playback passed the end of the range and should jump back to its start. */
export function shouldWrap(time: number, range: { start: number; end: number }) {
  // Seeks well past B are the viewer leaving the range, so they are left alone.
  return time >= range.end && time < range.end + 2;
}

export function roundTime(seconds: number) {
  return Math.round(seconds * 10) / 10;
}

export function formatTenths(seconds: number) {
  const total = Math.max(0, seconds);
  const whole = Math.floor(total);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, '0');
  const tenth = Math.floor((total - whole) * 10);
  const clock = hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
  return `${clock}.${tenth}`;
}
