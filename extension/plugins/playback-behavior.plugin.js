// @ts-check

import { requestPlayerResponse, watchVideoPlayer } from './shared/player';
import { hasStartParam, isKeepPlayingDialog } from './shared/playback-behavior';

const dialogSelector = 'yt-confirm-dialog-renderer, ytm-confirm-dialog-renderer';
const popupSelector = 'ytd-popup-container, ytm-popup-container';
const trailerSelector = 'ytd-channel-video-player-renderer';

/** @type {import('../plugin-engine').Plugin} */
const plugin = {
  id: 'playback-behavior',
  name: 'Playback Behavior',
  description: 'Stop interruptions and unwanted autoplay, start videos your way, and keep the original audio.',
  version: '1.0.0',
  authors: ['Antinity'],
  options: {
    keepPlaying: {
      type: 'boolean', label: 'Keep playing', default: true,
      tooltip: 'Automatically confirms "Video paused. Continue watching?" and "Are you still watching?".',
    },
    noAutonav: {
      type: 'boolean', label: 'Turn off autoplay of the next video', default: false,
      tooltip: 'Switches YouTube\'s autoplay toggle off once per page load. You can turn it back on during the session.',
    },
    noAutoStart: {
      type: 'boolean', label: 'Don\'t start videos automatically', default: false,
      tooltip: 'Pauses each newly opened video until you press play. Videos that follow the end of another video still play.',
    },
    fromStart: {
      type: 'boolean', label: 'Start videos from the beginning', default: false,
      tooltip: 'Ignores YouTube\'s saved resume position. Links with a start time (t=) are left alone.',
    },
    pauseTrailers: {
      type: 'boolean', label: 'Pause channel trailers', default: true,
      tooltip: 'Stops the trailer or featured video from autoplaying on channel home pages.',
    },
    originalAudio: {
      type: 'boolean', label: 'Always use the original audio track', default: true,
      tooltip: 'On videos with several audio tracks (such as auto-dubbed ones), switches to the original-language track.',
    },
  },
  activate({ settings, onCleanup }) {
    const controller = new AbortController();
    const { signal } = controller;
    onCleanup(() => controller.abort());

    let lastGesture = -Infinity;
    let lastEnded = -Infinity;
    /** @type {{ video: HTMLVideoElement, start: number, until: number } | undefined} */
    let hold;
    let currentId = '';
    let autonavDone = false;
    const handled = { pause: '', begin: '', audio: '' };

    const gesture = (/** @type {Event} */ event) => {
      if (event.isTrusted) lastGesture = performance.now();
    };
    for (const type of ['pointerdown', 'keydown']) {
      document.addEventListener(type, gesture, { capture: true, passive: true, signal });
    }
    const recentGesture = () => performance.now() - lastGesture < 1500;

    document.addEventListener('ended', (event) => {
      if (event.target instanceof HTMLVideoElement) lastEnded = performance.now();
    }, { capture: true, signal });

    // Autoplay is blocked here by pausing every play event that no user gesture caused.
    document.addEventListener('play', (event) => {
      const video = event.target;
      if (!(video instanceof HTMLVideoElement)) return;
      if (settings.pauseTrailers && video.closest(trailerSelector)) {
        if (!recentGesture()) video.pause();
        return;
      }
      if (!hold || hold.video !== video) return;
      if (lastGesture > hold.start || performance.now() > hold.until) hold = undefined;
      else video.pause();
    }, { capture: true, signal });

    function pauseTrailers() {
      if (!settings.pauseTrailers || recentGesture()) return;
      for (const video of document.querySelectorAll(`${trailerSelector} video`)) {
        if (video instanceof HTMLVideoElement && !video.paused) video.pause();
      }
    }

    /** @param {Element} dialog */
    function isVisible(dialog) {
      return dialog.checkVisibility ? dialog.checkVisibility() : dialog.getClientRects().length > 0;
    }

    /** @type {WeakMap<Element, number>} */
    const dismissed = new WeakMap();
    function dismissDialogs() {
      for (const dialog of document.querySelectorAll(dialogSelector)) {
        if (!isVisible(dialog) || performance.now() - (dismissed.get(dialog) ?? -Infinity) < 3000) continue;
        const confirm = dialog.querySelector('#confirm-button button') ?? dialog.querySelector('#confirm-button');
        const cancel = dialog.querySelector('#cancel-button');
        const video = document.querySelector('#movie_player video');
        if (!(confirm instanceof HTMLElement) || !isKeepPlayingDialog({
          text: (dialog.textContent ?? '').trim().slice(0, 300),
          hasCancel: Boolean(cancel && !cancel.hasAttribute('hidden') && cancel.textContent?.trim()),
          paused: video instanceof HTMLVideoElement && video.paused,
          onWatchPage: location.pathname === '/watch',
        })) continue;
        dismissed.set(dialog, performance.now());
        confirm.click();
      }
    }

    /** @type {(() => void) | undefined} */
    let stopDialogWatch;
    function syncDialogWatch() {
      if (!settings.keepPlaying) {
        stopDialogWatch?.();
        return;
      }
      if (stopDialogWatch) return;
      let frame = 0;
      /** @type {Element | null} */
      let container = null;
      const schedule = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (!container?.isConnected) {
            // Wait for YouTube to create the popup container, then watch only that.
            container = document.querySelector(popupSelector);
            if (container) {
              observer.disconnect();
              observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class', 'opened'] });
            }
          }
          dismissDialogs();
        });
      };
      const observer = new MutationObserver(schedule);
      observer.observe(document.documentElement, { childList: true, subtree: true });
      schedule();
      stopDialogWatch = () => {
        observer.disconnect();
        cancelAnimationFrame(frame);
        stopDialogWatch = undefined;
      };
    }
    onCleanup(() => stopDialogWatch?.());

    const refresh = watchVideoPlayer(onCleanup, ({ player, video, id, mode }) => {
      currentId = id;
      const watch = location.pathname === '/watch';
      let complete = true;

      if (settings.noAutoStart && watch && handled.pause !== id) {
        handled.pause = id;
        // A video that follows the end of the previous one is playlist or autoplay advance.
        if (performance.now() - lastEnded > 10_000) {
          const start = performance.now();
          hold = { video, start, until: start + 8000 };
          if (!video.paused) video.pause();
        }
      }

      if (settings.fromStart && watch && handled.begin !== id) {
        if (hasStartParam(new URL(location.href).searchParams)) handled.begin = id;
        else if (video.currentTime > 0.5) {
          video.currentTime = 0;
          handled.begin = id;
        } else if (video.readyState >= 3) handled.begin = id;
        else complete = false;
      }

      if (settings.originalAudio && handled.audio !== id) {
        const response = requestPlayerResponse(player, 'original-audio');
        if (response === 'set' || response === 'ok') handled.audio = id;
        else complete = false;
      }

      if (settings.noAutonav && !autonavDone && watch && mode !== 'embed') {
        const toggle = player.querySelector('.ytp-autonav-toggle-button');
        if (toggle instanceof HTMLElement) {
          if (toggle.getAttribute('aria-checked') === 'true') toggle.click();
          autonavDone = true;
        } else complete = false;
      }

      return complete;
    });

    syncDialogWatch();
    pauseTrailers();

    return {
      onNavigate() {
        refresh();
        pauseTrailers();
      },
      onSettingsChange(next) {
        // Enabling an option mid-video should not touch the video that is already playing.
        if (next.noAutoStart && !settings.noAutoStart) handled.pause = currentId;
        if (next.fromStart && !settings.fromStart) handled.begin = currentId;
        if (next.noAutonav && !settings.noAutonav) autonavDone = false;
        if (next.originalAudio && !settings.originalAudio) handled.audio = '';
        settings = next;
        syncDialogWatch();
        pauseTrailers();
        refresh();
      },
    };
  },
};

export default plugin;
