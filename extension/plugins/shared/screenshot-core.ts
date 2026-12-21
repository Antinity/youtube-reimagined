const maxNameLength = 120;

/** Formats a time for file names: "05-09", or "1-02-03" when the video is an hour in. */
export function formatClock(seconds: number) {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}-${minutes}-${rest}` : `${minutes}-${rest}`;
}

/** Removes characters that file systems reject, plus control characters and trailing dots or spaces. */
export function safeFileName(name: string) {
  return name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '');
}

export type ImageFormat = 'png' | 'jpeg';

export function screenshotFileName(title: string, seconds: number, format: ImageFormat) {
  const base = safeFileName(title).slice(0, maxNameLength).trim() || 'YouTube';
  return `${base} ${formatClock(seconds)}.${format === 'png' ? 'png' : 'jpg'}`;
}

/** Strips YouTube's notification count and site suffix from a tab title. */
export function titleFromDocument(title: string) {
  return title.replace(/^\(\d+\)\s*/, '').replace(/\s*-\s*YouTube$/, '').trim();
}
