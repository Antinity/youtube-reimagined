import { shortcutFromEvent } from '@/plugin-engine/shortcut';
import { screenshotFileName, titleFromDocument, type ImageFormat } from './screenshot-core';
import {
  createControlButton, createToast, installStyles, isAdShowing, isEditable, isolateEvents, observeControls, placeInControls,
} from './playback-tools-ui';

export interface ScreenshotSettings {
  action: 'download' | 'clipboard';
  format: ImageFormat;
  shortcut: string;
}

interface Attachment {
  player: HTMLElement;
  video: HTMLVideoElement;
  controller: AbortController;
  stopObserving?: () => void;
}

const cameraIcon = 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z';
const jpegQuality = 0.95;

function encode(canvas: HTMLCanvasElement, format: ImageFormat) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, `image/${format}`, format === 'jpeg' ? jpegQuality : undefined);
  });
}

function videoTitle(player: HTMLElement) {
  const heading = document.querySelector('ytd-watch-metadata h1')?.textContent?.trim()
    || player.querySelector('.ytp-title-link')?.textContent?.trim();
  return heading || titleFromDocument(document.title);
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.hidden = true;
  (document.body ?? document.documentElement).append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function mountScreenshot(initial: ScreenshotSettings) {
  let settings = initial;
  let attachment: Attachment | undefined;
  let busy = false;
  let placeFrame = 0;
  const lifetime = new AbortController();
  const removeStyles = installStyles();
  const toast = createToast();
  const button = createControlButton('Take screenshot', { icon: cameraIcon });
  isolateEvents(button);

  function applySettings() {
    const key = settings.shortcut;
    const verb = settings.action === 'clipboard' ? 'Copy screenshot' : 'Save screenshot';
    button.title = key ? `${verb} (${key})` : verb;
    button.setAttribute('aria-label', button.title);
  }

  async function capture() {
    if (!attachment || busy) return;
    const { video, player } = attachment;
    if (isAdShowing(player)) return toast.show('Screenshots are unavailable during ads');
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth || !video.videoHeight) {
      return toast.show('The video is not ready yet');
    }

    busy = true;
    const { action, format } = settings;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('No canvas context');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      // The browser's clipboard only accepts PNG images, so copies always use PNG.
      const blob = await encode(canvas, action === 'clipboard' ? 'png' : format);
      if (!blob) throw new Error('Could not encode the frame');

      if (action === 'clipboard') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          toast.show('Screenshot copied to clipboard');
        } catch (error) {
          console.error('Could not copy the screenshot', error);
          toast.show('Could not copy the screenshot. Allow clipboard access or choose Download in the plugin settings.', 4500);
        }
      } else {
        download(blob, screenshotFileName(videoTitle(player), video.currentTime, format));
        toast.show('Screenshot saved');
      }
    } catch (error) {
      console.error('Could not capture a screenshot', error);
      toast.show('Could not capture this frame. The video may be protected.', 4000);
    } finally {
      busy = false;
    }
  }

  function place() {
    placeFrame = 0;
    if (!attachment) return;
    placeInControls(attachment.player, button);
    toast.place(attachment.player);
  }

  button.addEventListener('click', () => void capture());
  window.addEventListener('keydown', (event) => {
    if (!attachment || !settings.shortcut || event.defaultPrevented || event.isComposing || event.repeat
      || isEditable(event.composedPath()[0]) || shortcutFromEvent(event) !== settings.shortcut) return;
    event.preventDefault();
    event.stopPropagation();
    void capture();
  }, { capture: true, signal: lifetime.signal });

  applySettings();

  function detach() {
    attachment?.controller.abort();
    attachment?.stopObserving?.();
    attachment = undefined;
    window.cancelAnimationFrame(placeFrame);
    placeFrame = 0;
    toast.hide();
    button.remove();
    toast.node.remove();
  }

  return {
    /** Returns false when the player controls are not ready yet so the caller can retry. */
    attach(player: HTMLElement, video: HTMLVideoElement) {
      if (!player.querySelector('.ytp-chrome-bottom') || !player.querySelector('.ytp-right-controls')) return false;
      if (attachment?.player !== player || attachment.video !== video) {
        detach();
        attachment = { player, video, controller: new AbortController() };
        attachment.stopObserving = observeControls(player, () => {
          if (!placeFrame) placeFrame = requestAnimationFrame(place);
        });
      }
      place();
      return true;
    },
    detach,
    update(next: ScreenshotSettings) {
      settings = next;
      applySettings();
    },
    dispose() {
      detach();
      lifetime.abort();
      toast.dispose();
      removeStyles();
    },
  };
}
