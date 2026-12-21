import { browser } from 'wxt/browser';
import { shortcutFromEvent } from '@/plugin-engine/shortcut';
import styles from './sponsor-block.css?inline';
import {
  actionLabels, categories, categoryColor, categoryIds, fetchSegments, guidelinesUrl, loadDrafts, loadStats, loadVotes,
  maxDescription, maxDrafts, pruneDrafts, recordSkip, reportViewed, saveDrafts, saveVote, SponsorBlockError, submitSegments,
  vote, voteCategory,
  type ActionType, type Category, type DraftSegment, type Segment, type VoteType,
} from './sponsor-block-api';

/** auto: act without asking. manual: show a button. show: timeline only. off: ignore. */
export type CategoryMode = 'auto' | 'manual' | 'show' | 'off';

export interface SponsorBlockSettings {
  modes: Readonly<Record<Category, CategoryMode>>;
  minDuration: number;
  showNotice: boolean;
  noticeSeconds: number;
  showMarkers: boolean;
  skipShortcut: string;
  showUpcoming: boolean;
  showTimeWithoutSkips: boolean;
  segmentShortcut: string;
  showSubmitButton: boolean;
  countSkips: boolean;
  accent: string;
}

interface Attachment {
  player: HTMLElement;
  video: HTMLVideoElement;
  id: string;
  controller: AbortController;
  observer: MutationObserver;
}

interface ToastAction {
  label: string;
  run(): void;
}

type ResultKind = 'skipped' | 'unskipped' | 'muted' | 'unmuted' | 'jumped';

const svgNamespace = 'http://www.w3.org/2000/svg';
const icons = {
  logo: 'M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z',
  record: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm0-13a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  stop: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM8.5 8.5h7v7h-7z',
  up: 'M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z',
  down: 'M15 3H6c-.83 0-1.54.5-1.84 1.22l-3.02 7.05c-.09.23-.14.47-.14.73v2c0 1.1.9 2 2 2h6.31l-.95 4.57-.03.32c0 .41.17.79.44 1.06L9.83 23l6.59-6.59c.36-.36.58-.86.58-1.41V5c0-1.1-.9-2-2-2zm4 0v12h4V3h-4z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  remove: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  edit: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  now: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
};

const cacheLifetime = 10 * 60 * 1000;
/** Seconds before a segment's end at which it counts as finished, so a skip never lands back inside it. */
const endMargin = 0.2;
/** Real seconds of warning before an automatic skip. */
const upcomingSeconds = 3;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(className: string, label?: string) {
  const node = element('button', className);
  node.type = 'button';
  if (label) {
    node.setAttribute('aria-label', label);
    node.title = label;
  }
  return node;
}

// YouTube enforces Trusted Types, so icons are built with DOM calls instead of innerHTML.
function svgIcon(path: string) {
  const svg = document.createElementNS(svgNamespace, 'svg');
  const shape = document.createElementNS(svgNamespace, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  shape.setAttribute('d', path);
  svg.append(shape);
  return { svg, shape };
}

function iconButton(className: string, label: string, path: string) {
  const node = button(className, label);
  node.append(svgIcon(path).svg);
  return node;
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Like formatTime, with milliseconds when they matter, for editing exact segment times. */
function formatExact(seconds: number) {
  const rounded = Math.round(Math.max(0, seconds) * 1000) / 1000;
  const whole = Math.floor(rounded);
  const fraction = (rounded - whole).toFixed(3).slice(1).replace(/\.?0+$/, '');
  return formatTime(whole) + fraction;
}

/** Reads "1:02:03.5", "2:03", or "123.4". Returns undefined for anything else. */
function parseTime(text: string) {
  const parts = text.trim().split(':');
  if (parts.length > 3 || parts.some((part) => !/^\d+(?:\.\d+)?$/.test(part))) return undefined;
  if (parts.slice(0, -1).some((part) => part.includes('.'))) return undefined;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return `${Math.round(seconds)} seconds`;
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `${hours} hour${hours === 1 ? '' : 's'}${rest ? ` ${rest} min` : ''}`;
}

function isEditable(target: EventTarget | undefined | null) {
  return target instanceof HTMLElement && (target.isContentEditable || target.matches('input, textarea, select'));
}

function isTimed(segment: Segment) {
  return segment.actionType === 'skip' || segment.actionType === 'mute';
}

function segmentName(segment: Pick<Segment, 'category' | 'actionType' | 'description'>) {
  if (segment.actionType === 'chapter') return segment.description || 'Chapter';
  return categories[segment.category].label;
}

export function mountSponsorBlock(initial: SponsorBlockSettings) {
  let settings = initial;
  let attachment: Attachment | undefined;
  let segments: Segment[] = [];
  let status: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  let statusMessage = '';
  let loadController: AbortController | undefined;
  /** Segments you chose to watch (Unskip) or that you downvoted. */
  const unskipped = new Set<string>();
  /** Skip buttons you closed. */
  const dismissed = new Set<string>();
  /** Manual mute segments you asked to mute. */
  const chosen = new Set<string>();
  /** Your votes, kept between visits so a segment you downvoted never skips you again. */
  let votes = new Map<string, 0 | 1>();
  const cache = new Map<string, { segments: Segment[]; at: number }>();
  let drafts: DraftSegment[] = [];
  let recordingStart: number | undefined;
  let mutedBy: string | undefined;
  let highlightHandled = false;
  let promptSegment: Segment | undefined;
  /** action: a skip, mute, or jump button. upcoming: the countdown before an automatic skip. */
  let promptKind: 'action' | 'upcoming' = 'action';
  let promptKey = '';
  let draftToken = 0;
  let durationText = '';
  let hoverFrame = 0;
  let resultSegment: Segment | undefined;
  let submitting = false;
  let submitMessage = '';
  let editing: string | undefined;
  let tickTimer = 0;
  let noticeTimer = 0;
  let toastTimer = 0;
  let highlightTimer = 0;
  let placeFrame = 0;
  let openController: AbortController | undefined;
  const lifetime = new AbortController();

  const style = element('style', undefined, styles);

  const toggle = button('yr-sb-button');
  const toggleIcon = svgIcon(icons.logo);
  toggle.append(toggleIcon.svg);
  toggle.setAttribute('aria-haspopup', 'dialog');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'yr-sb-panel');

  const record = button('yr-sb-button');
  const recordIcon = svgIcon(icons.record);
  record.append(recordIcon.svg);

  const markers = element('div', 'yr-sb-markers');

  const panel = element('div', 'yr-sb-panel');
  panel.id = 'yr-sb-panel';
  panel.hidden = true;
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'SponsorBlock');
  const header = element('div', 'yr-sb-header');
  const count = element('span', 'yr-sb-count');
  const closeButton = iconButton('yr-sb-icon-button', 'Close SponsorBlock', icons.close);
  header.append(element('h2', 'yr-sb-title', 'SponsorBlock'), count, element('span', 'yr-sb-spacer'), closeButton);
  const body = element('div', 'yr-sb-body');
  const footer = element('div', 'yr-sb-footer');
  const stats = element('p', 'yr-sb-stats');
  const credit = element('a', 'yr-sb-credit', 'Uses SponsorBlock data from sponsor.ajay.app');
  credit.href = 'https://sponsor.ajay.app/';
  credit.target = '_blank';
  credit.rel = 'noopener noreferrer';
  footer.append(stats, credit);
  panel.append(header, body, footer);

  // Shown after something happened: "Skipped Sponsor" with Unskip and votes.
  const notice = element('div', 'yr-sb-notice');
  notice.setAttribute('role', 'status');

  // Shown while inside a segment set to "Show a skip button".
  const prompt = element('div', 'yr-sb-prompt');
  const promptButton = button('yr-sb-prompt-button');
  const promptDismiss = iconButton('yr-sb-prompt-close', 'Hide this button', icons.close);
  prompt.append(promptButton, promptDismiss);

  const toast = element('div', 'yr-sb-toast');
  toast.setAttribute('role', 'status');
  const toastText = element('span');
  const toastAction = button('yr-sb-toast-action');
  toastAction.hidden = true;
  toast.append(toastText, toastAction);

  const label = button('yr-sb-label');
  const chapter = element('span', 'yr-sb-chapter');
  const duration = element('span', 'yr-sb-duration');
  duration.title = 'Length without SponsorBlock segments';
  const hover = element('div', 'yr-sb-hover');
  hover.setAttribute('aria-hidden', 'true');

  (document.head ?? document.documentElement).append(style);

  // Clicks, double-clicks, and keys inside our UI must not pause, fullscreen, or trigger YouTube shortcuts.
  for (const surface of [panel, notice, prompt, toast]) {
    for (const type of ['click', 'dblclick', 'contextmenu', 'keyup', 'keypress', 'mousedown']) {
      surface.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  const modeOf = (segment: Segment): CategoryMode => settings.modes[segment.category] ?? 'off';
  const active = () => segments.filter((segment) => modeOf(segment) !== 'off'
    && (!isTimed(segment) || segment.end - segment.start >= settings.minDuration));
  const effectiveEnd = (segment: Segment) => Math.min(segment.end, attachment?.video.duration || Infinity);
  /** You chose to watch it (Unskip) or said it is wrong (downvote). */
  const rejected = (segment: Segment) => unskipped.has(segment.uuid) || votes.get(segment.uuid) === 0;
  const automatic = (segment: Segment) => !rejected(segment)
    && (modeOf(segment) === 'auto' || chosen.has(segment.uuid));
  const inside = (segment: Segment, time: number) => time >= segment.start && time < effectiveEnd(segment) - endMargin;

  function isCurrentVideo() {
    return Boolean(attachment) && location.pathname === '/watch'
      && new URLSearchParams(location.search).get('v') === attachment!.id
      && !attachment!.player.matches('.ad-showing, .ad-interrupting');
  }

  function applySettings() {
    for (const node of [toggle, record, markers, panel, notice, prompt, toast, label, hover]) {
      node.style.setProperty('--yr-sb-accent', settings.accent);
    }
    record.hidden = !settings.showSubmitButton;
    refreshRecordButton();
  }

  function refreshRecordButton() {
    const key = settings.segmentShortcut ? ` (${settings.segmentShortcut})` : '';
    const text = recordingStart === undefined ? `Mark where a segment starts${key}` : `Mark where the segment ends${key}`;
    record.title = text;
    record.setAttribute('aria-label', text);
    record.toggleAttribute('data-recording', recordingStart !== undefined);
    recordIcon.shape.setAttribute('d', recordingStart === undefined ? icons.record : icons.stop);
  }

  // Toasts

  function showToast(message: string, action?: ToastAction) {
    toastText.textContent = message;
    toastAction.hidden = !action;
    toastAction.onclick = action ? () => { hideToast(); action.run(); } : null;
    if (action) toastAction.textContent = action.label;
    toast.dataset.visible = 'true';
    toast.dataset.interactive = String(Boolean(action));
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, action ? 5000 : 2600);
  }

  function hideToast() {
    window.clearTimeout(toastTimer);
    delete toast.dataset.visible;
    delete toast.dataset.interactive;
  }

  // Loading

  async function load(force = false) {
    if (!attachment) return;
    const { id } = attachment;
    loadController?.abort();
    const cached = cache.get(id);
    if (!force && cached && Date.now() - cached.at < cacheLifetime) {
      segments = cached.segments;
      status = 'ready';
      render();
      tick();
      return;
    }
    const controller = new AbortController();
    loadController = controller;
    status = 'loading';
    render();
    try {
      const items = await fetchSegments(id, controller.signal);
      if (controller.signal.aborted) return;
      cache.set(id, { segments: items, at: Date.now() });
      segments = items;
      status = 'ready';
    } catch (error) {
      if (controller.signal.aborted) return;
      segments = [];
      status = 'error';
      statusMessage = error instanceof SponsorBlockError ? error.message : 'Could not load segments.';
      if (!(error instanceof SponsorBlockError)) console.error('Could not load SponsorBlock segments', error);
    }
    render();
    tick();
  }

  // Playback

  function chainEnd(first: Segment) {
    // Skip straight past overlapping or back-to-back segments instead of landing in the next one.
    let end = effectiveEnd(first);
    let extended = true;
    while (extended) {
      extended = false;
      for (const segment of active()) {
        if (segment.actionType !== 'skip' || !automatic(segment)) continue;
        if (segment.start <= end + endMargin && effectiveEnd(segment) > end) {
          end = effectiveEnd(segment);
          extended = true;
        }
      }
    }
    return end;
  }

  function skip(segment: Segment, chain: boolean) {
    if (!attachment) return;
    const { video } = attachment;
    const from = video.currentTime;
    const to = chain ? chainEnd(segment) : effectiveEnd(segment);
    video.currentTime = to;
    void recordSkip(Math.max(0, to - from));
    if (settings.countSkips) reportViewed(segment.uuid);
    showResult(segment, 'skipped');
  }

  function unskip(segment: Segment) {
    if (!attachment) return;
    unskipped.add(segment.uuid);
    if (segment.actionType === 'mute') {
      restoreMute();
      showResult(segment, 'unmuted');
    } else {
      attachment.video.currentTime = segment.start;
      showResult(segment, 'unskipped');
    }
    tick();
  }

  function redo(segment: Segment) {
    unskipped.delete(segment.uuid);
    if (segment.actionType === 'mute') {
      chosen.add(segment.uuid);
      tick();
    } else {
      skip(segment, false);
    }
  }

  function restoreMute() {
    if (mutedBy && attachment) attachment.video.muted = false;
    mutedBy = undefined;
  }

  function updateMute(now: number, timed: Segment[]) {
    if (!attachment) return;
    const { video } = attachment;
    if (mutedBy && !video.muted) {
      // You unmuted during the segment, so leave it alone.
      unskipped.add(mutedBy);
      mutedBy = undefined;
    }
    const segment = timed.find((item) => item.actionType === 'mute' && automatic(item) && inside(item, now));
    if (segment && !mutedBy && !video.muted) {
      video.muted = true;
      mutedBy = segment.uuid;
      if (settings.countSkips) reportViewed(segment.uuid);
      showResult(segment, 'muted');
    } else if (!segment && mutedBy) {
      restoreMute();
    }
  }

  function updateHighlight(now: number, list: Segment[]) {
    const highlight = list.find((segment) => segment.actionType === 'poi');
    if (!highlight || highlightHandled || !attachment) return undefined;
    if (now >= highlight.start - 1) {
      highlightHandled = true;
      return undefined;
    }
    const mode = modeOf(highlight);
    if (mode === 'auto' && now < 3) {
      highlightHandled = true;
      attachment.video.currentTime = highlight.start;
      showResult(highlight, 'jumped', now);
      return undefined;
    }
    if (mode !== 'manual' || dismissed.has(highlight.uuid)) return undefined;
    if (!highlightTimer) {
      highlightTimer = window.setTimeout(() => {
        highlightHandled = true;
        tick();
      }, Math.max(8, settings.noticeSeconds * 2) * 1000);
    }
    return highlight;
  }

  function tick() {
    window.clearTimeout(tickTimer);
    tickTimer = 0;
    if (!attachment || status !== 'ready' || !isCurrentVideo()) {
      hidePrompt();
      return;
    }
    const { video } = attachment;
    const now = video.currentTime;
    const list = active();
    const timed = list.filter(isTimed);
    updateMute(now, timed);

    const autoSkip = timed.find((segment) => segment.actionType === 'skip' && automatic(segment) && inside(segment, now));
    if (autoSkip) {
      skip(autoSkip, true);
      return;
    }

    const manual = timed.find((segment) => modeOf(segment) === 'manual' && !chosen.has(segment.uuid)
      && !rejected(segment) && !dismissed.has(segment.uuid) && inside(segment, now));
    const target = manual ?? updateHighlight(now, list);
    const upcoming = !target && settings.showUpcoming && !video.paused && video.playbackRate
      ? timed.find((segment) => segment.actionType === 'skip' && automatic(segment) && !dismissed.has(segment.uuid)
        && segment.start > now && (segment.start - now) / video.playbackRate <= upcomingSeconds)
      : undefined;
    if (target) showPrompt(target, 'action');
    else if (upcoming) showPrompt(upcoming, 'upcoming', Math.ceil((upcoming.start - now) / video.playbackRate));
    else hidePrompt();
    updateChapter(now, list);
    renderLabel();
    renderDuration();

    // Timeupdate fires only about four times a second; a timer lands the next skip on time.
    if (video.paused || !video.playbackRate) return;
    let next = Infinity;
    for (const segment of timed) {
      if (segment.start > now) next = Math.min(next, segment.start);
      else if (effectiveEnd(segment) > now) next = Math.min(next, effectiveEnd(segment) - endMargin + 0.01);
    }
    const delay = (next - now) / video.playbackRate;
    if (delay < 1) tickTimer = window.setTimeout(tick, Math.max(0, delay * 1000));
  }

  // Prompt and notice

  function showPrompt(segment: Segment, kind: 'action' | 'upcoming', seconds = 0) {
    const nextKey = `${segment.uuid}:${kind}:${seconds}`;
    if (promptKey === nextKey && prompt.dataset.visible === 'true') return;
    promptKey = nextKey;
    promptSegment = segment;
    promptKind = kind;
    if (kind === 'upcoming') {
      const name = categories[segment.category].label.toLowerCase();
      const dot = element('span', 'yr-sb-dot');
      dot.style.background = categoryColor(segment.category);
      promptButton.replaceChildren(dot, element('span', undefined, `Skipping ${name} in ${seconds}s`),
        element('span', 'yr-sb-prompt-action', "Don't skip"));
      promptButton.setAttribute('aria-label', `Don't skip ${name}`);
      promptDismiss.title = 'Hide this warning';
      promptDismiss.setAttribute('aria-label', promptDismiss.title);
      prompt.dataset.visible = 'true';
      placePlayerUi();
      return;
    }
    promptDismiss.title = 'Hide this button';
    promptDismiss.setAttribute('aria-label', promptDismiss.title);
    const key = settings.skipShortcut;
    const verb = segment.actionType === 'poi' ? 'Jump to highlight' : segment.actionType === 'mute' ? 'Mute' : 'Skip';
    const text = segment.actionType === 'poi' ? verb : `${verb} ${categories[segment.category].label.toLowerCase()}`;
    const dot = element('span', 'yr-sb-dot');
    dot.style.background = categoryColor(segment.category);
    const kbd = element('kbd', 'yr-sb-key', key);
    kbd.hidden = !key;
    promptButton.replaceChildren(dot, element('span', undefined, text), kbd, svgIcon(icons.logo).svg);
    promptButton.setAttribute('aria-label', key ? `${text} (${key})` : text);
    prompt.dataset.visible = 'true';
    placePlayerUi();
  }

  function hidePrompt() {
    promptSegment = undefined;
    promptKey = '';
    delete prompt.dataset.visible;
  }

  function acceptPrompt() {
    const segment = promptSegment;
    if (!segment || !attachment) return;
    const kind = promptKind;
    hidePrompt();
    if (kind === 'upcoming') {
      unskipped.add(segment.uuid);
      showToast(`Won't skip this ${categories[segment.category].label.toLowerCase()}`, {
        label: 'Undo', run: () => { unskipped.delete(segment.uuid); tick(); },
      });
      tick();
    } else if (segment.actionType === 'poi') {
      highlightHandled = true;
      const from = attachment.video.currentTime;
      attachment.video.currentTime = segment.start;
      showResult(segment, 'jumped', from);
    } else if (segment.actionType === 'mute') {
      chosen.add(segment.uuid);
      tick();
    } else {
      skip(segment, false);
    }
  }

  function dismissPrompt() {
    const segment = promptSegment;
    if (!segment) return;
    dismissed.add(segment.uuid);
    if (segment.actionType === 'poi') highlightHandled = true;
    hidePrompt();
  }

  /** `from` is where playback was before a highlight jump, for Go back. */
  function showResult(segment: Segment, kind: ResultKind, from = 0) {
    if (!settings.showNotice) return;
    resultSegment = segment;
    const name = segmentName(segment);
    const lower = name.toLowerCase();
    const messages: Record<ResultKind, string> = {
      skipped: `Skipped ${lower}`,
      unskipped: `Watching ${lower}`,
      muted: `Muted ${lower}`,
      unmuted: `Unmuted ${lower}`,
      jumped: 'Jumped to the highlight',
    };
    const dot = element('span', 'yr-sb-dot');
    dot.style.background = categoryColor(segment.category);
    const text = element('span', 'yr-sb-notice-text', messages[kind]);

    const undo = button('yr-sb-notice-action');
    const undoLabels: Record<ResultKind, string> = {
      skipped: 'Unskip', unskipped: 'Skip', muted: 'Unmute', unmuted: 'Mute', jumped: 'Go back',
    };
    undo.textContent = undoLabels[kind];
    undo.addEventListener('click', () => {
      if (kind === 'skipped' || kind === 'muted') unskip(segment);
      else if (kind === 'jumped') {
        if (attachment) attachment.video.currentTime = from;
        hideNotice();
      } else redo(segment);
    });

    const voteButtons = voteControls(segment, 'yr-sb-icon-button');
    const close = iconButton('yr-sb-icon-button', 'Close', icons.close);
    close.addEventListener('click', hideNotice);

    const bar = element('span', 'yr-sb-notice-timer');
    bar.style.animationDuration = `${settings.noticeSeconds}s`;
    notice.replaceChildren(dot, text, undo, ...voteButtons, close, bar);
    notice.dataset.visible = 'true';
    placePlayerUi();
    restartNoticeTimer();
  }

  function restartNoticeTimer() {
    window.clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(hideNotice, settings.noticeSeconds * 1000);
  }

  function hideNotice() {
    window.clearTimeout(noticeTimer);
    resultSegment = undefined;
    delete notice.dataset.visible;
  }

  notice.addEventListener('pointerenter', () => {
    window.clearTimeout(noticeTimer);
    notice.dataset.paused = 'true';
  });
  notice.addEventListener('pointerleave', () => {
    delete notice.dataset.paused;
    if (notice.dataset.visible !== 'true') return;
    // Start the countdown and its bar over, so the notice never vanishes right after you move away.
    const bar = notice.querySelector<HTMLElement>('.yr-sb-notice-timer');
    if (bar) {
      bar.style.animationName = 'none';
      void bar.offsetWidth;
      bar.style.animationName = '';
    }
    restartNoticeTimer();
  });

  // Votes

  function voteControls(segment: Segment, className: string) {
    const up = iconButton(className, 'This segment is right', icons.up);
    const down = iconButton(className, 'This segment is wrong', icons.down);
    const mark = () => {
      const current = votes.get(segment.uuid);
      up.toggleAttribute('data-voted', current === 1);
      down.toggleAttribute('data-voted', current === 0);
      up.setAttribute('aria-pressed', String(current === 1));
      down.setAttribute('aria-pressed', String(current === 0));
    };
    mark();
    up.addEventListener('click', () => void castVote(segment, 1, [up, down], mark));
    down.addEventListener('click', () => void castVote(segment, 0, [up, down], mark));
    return [up, down];
  }

  async function castVote(segment: Segment, type: 0 | 1, controls: HTMLButtonElement[], mark: () => void) {
    const previous = votes.get(segment.uuid);
    const next: VoteType = previous === type ? 20 : type;
    for (const control of controls) control.disabled = true;
    try {
      await vote(segment.uuid, next);
      const before = previous === undefined ? 0 : previous === 1 ? 1 : -1;
      const after = next === 20 ? 0 : next === 1 ? 1 : -1;
      segment.votes += after - before;
      if (next === 20) votes.delete(segment.uuid);
      else votes.set(segment.uuid, type);
      void saveVote(segment.uuid, next === 20 ? undefined : type);
      if (next === 0 && isTimed(segment) && resultSegment === segment && notice.dataset.visible === 'true') {
        // A downvote from the notice means "that was not a sponsor": go back to it.
        unskip(segment);
      } else if (next === 0) {
        unskipped.add(segment.uuid);
      }
      showToast(next === 20 ? 'Vote removed' : 'Thanks for voting');
    } catch (error) {
      showToast(error instanceof SponsorBlockError ? error.message : 'Could not send your vote.');
    } finally {
      for (const control of controls) control.disabled = false;
      mark();
      renderSegmentsCount();
      renderDuration();
      if (!panel.hidden) renderPanel();
    }
  }

  async function changeCategory(segment: Segment, category: Category) {
    try {
      await voteCategory(segment.uuid, category);
      showToast(`Suggested ${categories[category].label.toLowerCase()} instead`);
    } catch (error) {
      showToast(error instanceof SponsorBlockError ? error.message : 'Could not change the category.');
    }
  }

  // Timeline, title label, and chapter name

  function renderMarkers() {
    const duration = attachment?.video.duration;
    const bar = attachment?.player.querySelector('.ytp-progress-bar');
    if (!bar || !settings.showMarkers || !duration || !Number.isFinite(duration)) {
      markers.remove();
      return;
    }
    if (markers.parentElement !== bar) bar.append(markers);
    const percent = (time: number) => `${Math.min(100, (time / duration) * 100)}%`;
    const nodes: HTMLElement[] = [];
    for (const segment of active()) {
      if (segment.start > duration) continue;
      if (isTimed(segment)) {
        const node = element('span', 'yr-sb-marker');
        node.style.insetInlineStart = percent(segment.start);
        node.style.inlineSize = `calc(${percent(Math.min(segment.end, duration))} - ${percent(segment.start)})`;
        node.style.background = categoryColor(segment.category);
        node.toggleAttribute('data-muted', segment.actionType === 'mute');
        nodes.push(node);
      } else if (segment.actionType === 'poi') {
        const node = element('span', 'yr-sb-marker yr-sb-point');
        node.style.insetInlineStart = percent(segment.start);
        node.style.background = categoryColor(segment.category);
        nodes.push(node);
      } else if (segment.actionType === 'chapter' && segment.start > 0) {
        const node = element('span', 'yr-sb-marker yr-sb-chapter-tick');
        node.style.insetInlineStart = percent(segment.start);
        nodes.push(node);
      }
    }
    for (const draft of drafts) {
      const node = element('span', 'yr-sb-marker yr-sb-draft');
      node.style.insetInlineStart = percent(draft.start);
      node.style.inlineSize = draft.actionType === 'poi' ? '' : `calc(${percent(draft.end)} - ${percent(draft.start)})`;
      nodes.push(node);
    }
    if (recordingStart !== undefined) {
      const node = element('span', 'yr-sb-marker yr-sb-point yr-sb-recording');
      node.style.insetInlineStart = percent(recordingStart);
      nodes.push(node);
    }
    markers.replaceChildren(...nodes);
  }

  function renderLabel() {
    const full = active().filter(({ actionType }) => actionType === 'full').sort((a, b) => b.votes - a.votes)[0];
    const title = document.querySelector('ytd-watch-metadata #title h1');
    if (!full || !title || !isCurrentVideo()) {
      label.remove();
      return;
    }
    const text = categories[full.category].label;
    if (label.dataset.uuid !== full.uuid) {
      const dot = element('span', 'yr-sb-dot');
      dot.style.background = categoryColor(full.category);
      label.replaceChildren(dot, element('span', undefined, text));
      label.dataset.uuid = full.uuid;
      label.title = `The whole video is labelled ${text.toLowerCase()}. Click to see SponsorBlock segments and vote.`;
      label.setAttribute('aria-label', label.title);
    }
    label.style.setProperty('--yr-sb-label', categoryColor(full.category));
    if (title.firstElementChild !== label) title.prepend(label);
  }

  function updateChapter(now: number, list: Segment[]) {
    const display = attachment?.player.querySelector('.ytp-time-display');
    const current = list.filter((segment) => segment.actionType === 'chapter' && segment.start <= now && now < segment.end)
      .sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
    if (!display || !current) {
      chapter.remove();
      return;
    }
    const text = `• ${current.description || 'Chapter'}`;
    if (chapter.textContent !== text) chapter.textContent = text;
    if (chapter.parentElement !== display) display.append(chapter);
  }

  /** Total time of the segments you skip or get a skip button for, counting overlaps once. */
  function skippedSeconds() {
    const total = attachment?.video.duration;
    if (!total || !Number.isFinite(total)) return 0;
    const ranges = active().filter((segment) => segment.actionType === 'skip' && !rejected(segment)
      && (modeOf(segment) === 'auto' || modeOf(segment) === 'manual'))
      .map((segment) => [segment.start, Math.min(segment.end, total)] as const)
      .filter(([start, end]) => end > start)
      .sort((a, b) => a[0] - b[0]);
    let sum = 0;
    let reach = 0;
    for (const [start, end] of ranges) {
      if (end <= reach) continue;
      sum += end - Math.max(start, reach);
      reach = end;
    }
    return sum;
  }

  function renderDuration() {
    const total = attachment?.video.duration;
    const skipped = settings.showTimeWithoutSkips && status === 'ready' ? skippedSeconds() : 0;
    durationText = total && Number.isFinite(total) && skipped >= 1 ? `(${formatTime(total - skipped)})` : '';
    placeDuration();
  }

  function placeDuration() {
    const anchor = attachment?.player.querySelector('.ytp-time-duration');
    if (!durationText || !anchor || !isCurrentVideo()) {
      duration.remove();
      return;
    }
    if (duration.textContent !== durationText) duration.textContent = durationText;
    if (anchor.nextElementSibling !== duration) anchor.after(duration);
  }

  // Timeline hover label

  function segmentAt(time: number, length: number) {
    // Points need some slack to be hoverable: half a percent of the video either side.
    const slack = length * 0.005;
    const list = active();
    return list.find((segment) => segment.actionType === 'poi' && Math.abs(segment.start - time) <= slack)
      ?? list.filter((segment) => isTimed(segment) && segment.start <= time && time < segment.end)
        .sort((a, b) => (a.end - a.start) - (b.end - b.start))[0];
  }

  function updateHover(event: PointerEvent) {
    hoverFrame = 0;
    if (!attachment || !settings.showMarkers || !isCurrentVideo()) return hideHover();
    const { player, video } = attachment;
    const bar = player.querySelector('.ytp-progress-bar');
    const length = video.duration;
    if (!bar || !length || !Number.isFinite(length)) return hideHover();
    const barBox = bar.getBoundingClientRect();
    if (!barBox.width) return hideHover();
    const fraction = Math.min(1, Math.max(0, (event.clientX - barBox.left) / barBox.width));
    const segment = segmentAt(fraction * length, length);
    if (!segment) return hideHover();

    const dot = element('span', 'yr-sb-dot');
    dot.style.background = categoryColor(segment.category);
    const extra = segment.actionType === 'mute' ? ' (muted)' : '';
    hover.replaceChildren(dot, element('span', undefined, segmentName(segment) + extra));
    if (hover.parentElement !== player) player.append(hover);
    // Sit just above YouTube's own preview tooltip when it is showing, otherwise just above the bar.
    const playerBox = player.getBoundingClientRect();
    const tip = [...player.querySelectorAll<HTMLElement>('.ytp-tooltip')]
      .map((node) => node.getBoundingClientRect()).find((box) => box.height > 0 && box.bottom <= barBox.bottom + 1);
    const top = tip ? Math.min(tip.top, barBox.top) : barBox.top;
    hover.style.insetBlockEnd = `${playerBox.bottom - top + 6}px`;
    hover.style.insetInlineStart = `${event.clientX - playerBox.left}px`;
    hover.dataset.visible = 'true';
  }

  function hideHover() {
    delete hover.dataset.visible;
  }

  // Recording new segments

  function setDrafts(next: DraftSegment[]) {
    drafts = next;
    if (attachment) void saveDrafts(attachment.id, next);
    renderMarkers();
    renderSegmentsCount();
    if (!panel.hidden) renderPanel();
  }

  function toggleRecording() {
    if (!attachment) return;
    const { video, player } = attachment;
    if (player.matches('.ad-showing, .ad-interrupting')) return showToast('Segments cannot be marked during ads');
    if (!Number.isFinite(video.duration)) return showToast('Segments cannot be added to live streams');
    const now = video.currentTime;
    if (recordingStart === undefined) {
      recordingStart = now;
      const key = settings.segmentShortcut;
      showToast(`Start marked at ${formatTime(now)}. ${key ? `Press ${key}` : 'Click the button again'} where it ends.`);
    } else {
      const start = Math.min(recordingStart, now);
      const end = Math.max(recordingStart, now);
      if (end - start < 0.5) {
        showToast('Play to where the segment ends, then mark it again');
        return;
      }
      recordingStart = undefined;
      if (drafts.length >= maxDrafts) {
        showToast(`Submit or delete your ${maxDrafts} new segments first`);
      } else {
        setDrafts([...drafts, { category: 'sponsor', actionType: 'skip', start, end, description: '' }]);
        showToast(`Segment added: ${formatTime(start)} to ${formatTime(end)}`, { label: 'Review', run: () => openPanel(true) });
      }
    }
    refreshRecordButton();
    renderMarkers();
  }

  function validateDraft(draft: DraftSegment, duration: number) {
    if (draft.actionType === 'full') return undefined;
    if (draft.start < 0 || draft.start > duration) return 'Start time is outside the video';
    if (draft.actionType === 'poi') return undefined;
    if (draft.end <= draft.start) return 'End time must be after the start';
    if (draft.end > duration + 1) return 'End time is past the end of the video';
    if (draft.actionType === 'chapter' && !draft.description.trim()) return 'Give the chapter a name';
    return undefined;
  }

  async function submit() {
    if (!attachment || submitting || !drafts.length) return;
    const { video, id } = attachment;
    const duration = video.duration;
    if (!Number.isFinite(duration)) return;
    for (const [index, draft] of drafts.entries()) {
      const problem = validateDraft(draft, duration);
      if (problem) {
        submitMessage = `Segment ${index + 1}: ${problem}.`;
        renderPanel();
        return;
      }
    }
    const sent = drafts.map((draft) => {
      if (draft.actionType === 'full') return { ...draft, start: 0, end: 0 };
      if (draft.actionType === 'poi') return { ...draft, end: draft.start };
      return { ...draft, end: Math.min(draft.end, duration) };
    });
    submitting = true;
    submitMessage = '';
    renderPanel();
    try {
      const uuids = await submitSegments(id, duration, sent);
      if (attachment?.id !== id) return;
      const added: Segment[] = sent.map((draft, index) => ({
        uuid: uuids[index] ?? `local-${crypto.randomUUID()}`,
        category: draft.category,
        actionType: draft.actionType,
        start: draft.start,
        end: draft.end,
        votes: 0,
        locked: false,
        description: draft.actionType === 'chapter' ? draft.description : '',
      }));
      segments = [...segments, ...added].sort((a, b) => a.start - b.start || a.end - b.end);
      cache.set(id, { segments, at: Date.now() });
      // Your own fresh segments should not skip you while you check them.
      for (const segment of added) unskipped.add(segment.uuid);
      setDrafts([]);
      showToast(`Submitted ${added.length} segment${added.length === 1 ? '' : 's'}. Thank you!`);
    } catch (error) {
      submitMessage = error instanceof SponsorBlockError ? error.message : 'Could not submit segments.';
    } finally {
      submitting = false;
      renderPanel();
      renderMarkers();
    }
  }

  // Panel

  function renderSegmentsCount() {
    const total = active().length;
    count.hidden = total === 0;
    count.textContent = String(total);
    toggle.toggleAttribute('data-has-segments', total > 0);
    const base = status === 'loading' ? 'SponsorBlock: loading segments'
      : total ? `SponsorBlock: ${total} segment${total === 1 ? '' : 's'}` : 'SponsorBlock';
    toggle.title = base;
    toggle.setAttribute('aria-label', base);
  }

  function segmentRow(segment: Segment) {
    const row = element('li', 'yr-sb-row');
    row.style.setProperty('--yr-sb-category', categoryColor(segment.category));
    if (modeOf(segment) === 'off') row.dataset.off = 'true';

    const info = element('div', 'yr-sb-info');
    const name = element('span', 'yr-sb-name', segmentName(segment));
    const extra = segment.actionType === 'mute' ? ' · muted' : segment.actionType === 'chapter' ? ` · ${categories.chapter.label}` : '';
    if (extra) name.append(element('span', 'yr-sb-muted-text', extra));
    info.append(name);
    if (segment.actionType === 'full') {
      info.append(element('span', 'yr-sb-range', 'Whole video'));
    } else {
      const range = button('yr-sb-range yr-sb-link', `Jump to ${formatTime(segment.start)}`);
      range.textContent = segment.actionType === 'poi'
        ? formatTime(segment.start)
        : `${formatTime(segment.start)} – ${formatTime(segment.end)}`;
      range.addEventListener('click', () => {
        if (!attachment) return;
        if (isTimed(segment)) unskipped.add(segment.uuid);
        attachment.video.currentTime = segment.start;
      });
      info.append(range);
    }

    const score = element('span', 'yr-sb-votes', String(segment.votes));
    score.title = segment.locked ? 'Votes (locked by a SponsorBlock moderator)' : 'Votes';
    if (segment.locked) score.dataset.locked = 'true';
    const [up, down] = voteControls(segment, 'yr-sb-icon-button yr-sb-small');
    row.append(info, score, up!, down!);

    const options = categoryIds.filter((id) => id !== segment.category
      && (categories[id].actions as readonly ActionType[]).includes(segment.actionType));
    if (options.length && !segment.uuid.startsWith('local-')) {
      const edit = iconButton('yr-sb-icon-button yr-sb-small', 'Suggest a different category', icons.edit);
      edit.setAttribute('aria-expanded', String(editing === segment.uuid));
      edit.addEventListener('click', () => {
        editing = editing === segment.uuid ? undefined : segment.uuid;
        renderPanel();
      });
      row.append(edit);
      if (editing === segment.uuid) {
        const select = element('select', 'yr-sb-select yr-sb-wide');
        select.setAttribute('aria-label', 'Correct category');
        const placeholder = new Option('Choose the right category…', '');
        placeholder.disabled = true;
        select.append(placeholder, ...options.map((id) => new Option(categories[id].label, id)));
        select.value = '';
        select.addEventListener('change', () => {
          const value = select.value as Category;
          editing = undefined;
          renderPanel();
          void changeCategory(segment, value);
        });
        row.append(select);
      }
    }
    return row;
  }

  function timeField(draft: DraftSegment, key: 'start' | 'end') {
    const wrap = element('span', 'yr-sb-time-field');
    const input = element('input', 'yr-sb-input yr-sb-time');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.value = formatExact(draft[key]);
    input.setAttribute('aria-label', key === 'start' ? 'Start time' : 'End time');
    input.addEventListener('change', () => {
      const value = parseTime(input.value);
      if (value === undefined) input.value = formatExact(draft[key]);
      else {
        draft[key] = value;
        setDrafts([...drafts]);
      }
    });
    const now = iconButton('yr-sb-icon-button yr-sb-small', key === 'start' ? 'Set start to the current time' : 'Set end to the current time', icons.now);
    now.addEventListener('click', () => {
      if (!attachment) return;
      draft[key] = attachment.video.currentTime;
      setDrafts([...drafts]);
    });
    wrap.append(input, now);
    return wrap;
  }

  function draftRow(draft: DraftSegment, index: number) {
    const row = element('li', 'yr-sb-draft-row');
    row.style.setProperty('--yr-sb-category', categoryColor(draft.category));

    const top = element('div', 'yr-sb-draft-line');
    const category = element('select', 'yr-sb-select');
    category.setAttribute('aria-label', `Category for new segment ${index + 1}`);
    category.append(...categoryIds.map((id) => new Option(categories[id].label, id)));
    category.value = draft.category;
    category.addEventListener('change', () => {
      draft.category = category.value as Category;
      const allowed = categories[draft.category].actions as readonly ActionType[];
      if (!allowed.includes(draft.actionType)) draft.actionType = allowed[0]!;
      setDrafts([...drafts]);
    });
    const allowed = categories[draft.category].actions as readonly ActionType[];
    const action = element('select', 'yr-sb-select');
    action.setAttribute('aria-label', `Action for new segment ${index + 1}`);
    action.append(...allowed.map((id) => new Option(actionLabels[id], id)));
    action.value = draft.actionType;
    action.disabled = allowed.length < 2;
    action.addEventListener('change', () => {
      draft.actionType = action.value as ActionType;
      setDrafts([...drafts]);
    });
    const remove = iconButton('yr-sb-icon-button yr-sb-small', `Delete new segment ${index + 1}`, icons.remove);
    remove.addEventListener('click', () => {
      const removed = drafts.slice();
      setDrafts(drafts.filter((item) => item !== draft));
      showToast('New segment deleted', { label: 'Undo', run: () => setDrafts(removed) });
    });
    top.append(category, action, element('span', 'yr-sb-spacer'), remove);
    row.append(top);

    if (draft.actionType !== 'full') {
      const times = element('div', 'yr-sb-draft-line');
      times.append(timeField(draft, 'start'));
      if (draft.actionType !== 'poi') times.append(element('span', 'yr-sb-dash', '–'), timeField(draft, 'end'));
      const preview = button('yr-sb-text-button', 'Play from just before this segment');
      preview.textContent = 'Preview';
      preview.addEventListener('click', () => {
        if (!attachment) return;
        attachment.video.currentTime = Math.max(0, draft.start - 2);
        void attachment.video.play().catch(() => {});
      });
      times.append(element('span', 'yr-sb-spacer'), preview);
      row.append(times);
    }

    if (draft.actionType === 'chapter') {
      const name = element('input', 'yr-sb-input yr-sb-wide');
      name.type = 'text';
      name.maxLength = maxDescription;
      name.placeholder = 'Chapter name';
      name.value = draft.description;
      name.setAttribute('aria-label', 'Chapter name');
      name.addEventListener('input', () => { draft.description = name.value; });
      row.append(name);
    }
    return row;
  }

  function renderPanel() {
    const nodes: HTMLElement[] = [];

    if (status === 'loading') nodes.push(element('p', 'yr-sb-empty', 'Loading segments…'));
    else if (status === 'error') {
      const box = element('div', 'yr-sb-error');
      const retry = button('yr-sb-text-button');
      retry.textContent = 'Try again';
      retry.addEventListener('click', () => void load(true));
      box.append(element('span', undefined, statusMessage), retry);
      nodes.push(box);
    } else if (!segments.length) {
      nodes.push(element('p', 'yr-sb-empty', 'No one has added segments to this video yet.'));
    } else {
      const list = element('ul', 'yr-sb-list');
      list.append(...segments.map(segmentRow));
      nodes.push(list);
    }

    if (settings.showSubmitButton) {
      const section = element('section', 'yr-sb-submit');
      const heading = element('div', 'yr-sb-section-head');
      heading.append(element('h3', 'yr-sb-subtitle', drafts.length ? `Your new segments (${drafts.length})` : 'Add a segment'));
      const markButton = button('yr-sb-text-button');
      markButton.textContent = recordingStart === undefined ? 'Mark start now' : 'Mark end now';
      markButton.addEventListener('click', toggleRecording);
      heading.append(element('span', 'yr-sb-spacer'), markButton);
      section.append(heading);

      if (!drafts.length) {
        const key = settings.segmentShortcut;
        section.append(element('p', 'yr-sb-hint', recordingStart === undefined
          ? `Play to where a sponsor or other segment starts, then ${key ? `press ${key} or ` : ''}use the record button in the player. Do it again where it ends.`
          : `Started at ${formatTime(recordingStart)}. Now mark where it ends.`));
      } else {
        const list = element('ul', 'yr-sb-list');
        list.append(...drafts.map(draftRow));
        const send = button('yr-sb-primary');
        send.disabled = submitting;
        send.textContent = submitting ? 'Submitting…' : `Submit ${drafts.length} segment${drafts.length === 1 ? '' : 's'}`;
        send.addEventListener('click', () => void submit());
        const guide = element('p', 'yr-sb-hint');
        const link = element('a', 'yr-sb-link', 'SponsorBlock guidelines');
        link.href = guidelinesUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        guide.append('Only submit segments that follow the ', link, '. Bad submissions lower your trust.');
        section.append(list, send);
        if (submitMessage) section.append(element('p', 'yr-sb-error-text', submitMessage));
        section.append(guide);
      }
      nodes.push(section);
    }

    body.replaceChildren(...nodes);
  }

  async function renderStats() {
    try {
      const { skips, seconds } = await loadStats();
      stats.textContent = skips
        ? `You've skipped ${skips} segment${skips === 1 ? '' : 's'} and saved ${formatDuration(seconds)}.`
        : 'Skipped segments and time saved will show here.';
    } catch {
      stats.textContent = '';
    }
  }

  function openPanel(focusDrafts = false) {
    if (!attachment) return;
    if (panel.hidden) {
      panel.hidden = false;
      toggle.setAttribute('aria-expanded', 'true');
      openController = new AbortController();
      document.addEventListener('pointerdown', (event) => {
        const path = event.composedPath();
        if (!path.includes(panel) && !path.includes(toggle) && !path.includes(record) && !path.includes(label)
          && !path.includes(toast)) closePanel();
      }, { capture: true, signal: openController.signal });
    }
    placePlayerUi();
    renderPanel();
    void renderStats();
    if (focusDrafts) panel.querySelector('.yr-sb-submit')?.scrollIntoView({ block: 'nearest' });
  }

  function closePanel(returnFocus = false) {
    if (panel.hidden) return;
    openController?.abort();
    panel.hidden = true;
    editing = undefined;
    toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggle.focus();
  }

  function render() {
    renderSegmentsCount();
    renderMarkers();
    renderLabel();
    renderDuration();
    if (!panel.hidden) renderPanel();
  }

  // Placement inside YouTube's player

  function placePlayerUi() {
    placeFrame = 0;
    if (!attachment) return;
    const { player } = attachment;
    const controls = player.querySelector('.ytp-right-controls');
    if (controls) {
      const anchor = controls.querySelector('.ytp-settings-button');
      const wanted = settings.showSubmitButton ? [record, toggle] : [toggle];
      if (!settings.showSubmitButton) record.remove();
      // Only require our buttons somewhere before the settings button, not right next to it. Other plugins
      // (such as Timeline Bookmarks) put their own button there, and insisting on the same spot would loop.
      const placed = wanted.every((node, index) => node.parentElement === controls
        && (index === 0 || wanted[index - 1]!.nextElementSibling === node)
        && (!anchor || Boolean(node.compareDocumentPosition(anchor) & Node.DOCUMENT_POSITION_FOLLOWING)));
      if (!placed) {
        if (anchor) anchor.before(...wanted);
        else controls.prepend(...wanted);
      }
    }
    for (const node of [panel, notice, prompt, toast]) {
      if (node.parentElement !== player) player.append(node);
    }
    if (markers.parentElement !== player.querySelector('.ytp-progress-bar')) renderMarkers();
    renderLabel();
  }

  function schedulePlace() {
    if (!placeFrame) placeFrame = requestAnimationFrame(placePlayerUi);
  }

  // Events

  toggle.addEventListener('click', () => {
    if (panel.hidden) openPanel();
    else closePanel();
  });
  record.addEventListener('click', toggleRecording);
  label.addEventListener('click', () => {
    openPanel();
    attachment?.player.scrollIntoView({ block: 'nearest' });
  });
  closeButton.addEventListener('click', () => closePanel(true));
  promptButton.addEventListener('click', acceptPrompt);
  promptDismiss.addEventListener('click', dismissPrompt);
  panel.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      closePanel(true);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (!attachment || event.defaultPrevented || event.isComposing || event.repeat) return;
    const target = event.composedPath()[0];
    if (isEditable(target) || (target instanceof HTMLElement && target.closest('.yr-sb-panel, .yr-sb-notice, .yr-sb-prompt, .yr-sb-toast'))) return;
    const pressed = shortcutFromEvent(event);
    if (!pressed) return;
    if (pressed === settings.skipShortcut && promptSegment && promptKind === 'action') {
      event.preventDefault();
      event.stopPropagation();
      acceptPrompt();
    } else if (pressed === settings.segmentShortcut && settings.showSubmitButton && isCurrentVideo()) {
      event.preventDefault();
      event.stopPropagation();
      toggleRecording();
    }
  }, { capture: true, signal: lifetime.signal });

  applySettings();
  void pruneDrafts();
  void loadVotes().then((saved) => {
    // Votes cast in this tab before loading finished are newer, so they win.
    votes = new Map([...saved, ...votes]);
    render();
    tick();
  }, (error) => {
    if (browser.runtime?.id) console.error('Could not read your SponsorBlock votes', error);
  });

  function detach() {
    closePanel();
    loadController?.abort();
    loadController = undefined;
    window.clearTimeout(tickTimer);
    window.clearTimeout(highlightTimer);
    window.cancelAnimationFrame(placeFrame);
    tickTimer = 0;
    highlightTimer = 0;
    placeFrame = 0;
    restoreMute();
    draftToken++;
    window.cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
    attachment?.controller.abort();
    attachment?.observer.disconnect();
    attachment = undefined;
    segments = [];
    drafts = [];
    status = 'idle';
    recordingStart = undefined;
    highlightHandled = false;
    submitMessage = '';
    editing = undefined;
    unskipped.clear();
    dismissed.clear();
    chosen.clear();
    hidePrompt();
    hideNotice();
    hideToast();
    delete label.dataset.uuid;
    refreshRecordButton();
    durationText = '';
    for (const node of [toggle, record, markers, panel, notice, prompt, toast, label, chapter, duration, hover]) node.remove();
  }

  return {
    /** Returns false when the player controls are not ready yet so the caller can retry. */
    attach(player: HTMLElement, video: HTMLVideoElement, id: string) {
      if (!/^[\w-]{11}$/.test(id)) {
        detach();
        return true;
      }
      const chrome = player.querySelector('.ytp-chrome-bottom');
      if (!chrome || !player.querySelector('.ytp-right-controls')) return false;
      if (attachment?.player === player && attachment.video === video && attachment.id === id) {
        placePlayerUi();
        tick();
        return true;
      }

      detach();
      const controller = new AbortController();
      const observer = new MutationObserver(schedulePlace);
      attachment = { player, video, id, controller, observer };
      drafts = [];
      const token = ++draftToken;
      void loadDrafts(id).then((saved) => {
        if (token !== draftToken || !saved.length) return;
        // Keep anything you marked while the saved segments were loading.
        setDrafts([...saved, ...drafts].slice(0, maxDrafts));
      }, (error) => {
        if (browser.runtime?.id) console.error('Could not read your new SponsorBlock segments', error);
      });
      const options = { signal: controller.signal };
      // 'seeking' acts the moment you jump into a segment, before YouTube has buffered the new spot.
      for (const type of ['timeupdate', 'playing', 'seeking', 'seeked', 'ratechange', 'pause']) video.addEventListener(type, tick, options);
      video.addEventListener('durationchange', render, options);
      video.addEventListener('loadedmetadata', render, options);
      player.addEventListener('pointermove', (event) => {
        if (!(event.target instanceof Element) || !event.target.closest('.ytp-progress-bar-container')) {
          hideHover();
          return;
        }
        window.cancelAnimationFrame(hoverFrame);
        // Wait a frame so YouTube has moved its own tooltip before we line up with it.
        hoverFrame = window.requestAnimationFrame(() => updateHover(event));
      }, options);
      player.addEventListener('pointerleave', hideHover, options);
      // YouTube and other plugins rebuild the toolbar and title, so re-insert our parts when they disappear.
      observer.observe(chrome, { childList: true, subtree: true });
      placePlayerUi();
      render();
      void load();
      return true;
    },
    detach,
    update(next: SponsorBlockSettings) {
      settings = next;
      applySettings();
      if (!settings.showNotice) hideNotice();
      placePlayerUi();
      render();
      tick();
    },
    dispose() {
      detach();
      lifetime.abort();
      window.clearTimeout(noticeTimer);
      window.clearTimeout(toastTimer);
      style.remove();
    },
  };
}
