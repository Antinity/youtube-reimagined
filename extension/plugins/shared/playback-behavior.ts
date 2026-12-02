export interface AudioTrackInfo {
  id: string;
  label: string;
}

/** Decides whether a dialog is YouTube's "Continue watching?" prompt. */
export function isKeepPlayingDialog(info: { text: string; hasCancel: boolean; paused: boolean; onWatchPage: boolean }) {
  if (/continue watching|still watching/i.test(info.text)) return true;
  // Locale fallback: the prompt is a single-button dialog shown over a paused watch page.
  return info.onWatchPage && info.paused && !info.hasCancel;
}

/** True when the URL already asks for a start time, so the resume position must be kept. */
export function hasStartParam(params: URLSearchParams) {
  return ['t', 'start', 'time_continue'].some((name) => params.has(name));
}

/** Reduce an audio track object from the page player to its id and any human-readable strings. */
export function describeTrack(track: unknown): AudioTrackInfo {
  const strings: string[] = [];
  let id = '';
  if (track && typeof track === 'object') {
    for (const [key, value] of Object.entries(track)) {
      if (key === 'id' && typeof value === 'string') id = value;
      if (typeof value === 'string') strings.push(value);
      else if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const inner of Object.values(value)) if (typeof inner === 'string') strings.push(inner);
      }
    }
  }
  return { id, label: strings.join(' ') };
}

/**
 * Pick the original-language audio track. Auto-dubbed videos expose several tracks.
 * The track id ends in ".4" for the original and ".10" for auto-dubbed ones, which works in every UI language.
 * A label containing "original" is only a fallback because the label is translated.
 * Returns the index in `tracks`, or -1 when there is no choice to make.
 */
export function pickOriginalTrack(tracks: AudioTrackInfo[]) {
  if (tracks.length < 2) return -1;
  const byId = tracks.findIndex((track) => /\.4$/.test(track.id));
  return byId >= 0 ? byId : tracks.findIndex((track) => /original/i.test(track.label));
}
