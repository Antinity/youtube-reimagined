// Parameters YouTube adds to identify who shared a link or where it was clicked. Nothing a viewer needs.
const trackingParams = ['si', 'pp', 'feature', 'ab_channel', 'embeds_referring_euri', 'embeds_referring_origin', 'source_ve_path'];
const youtubeHost = /^(?:(?:www|m|music)\.)?youtube\.com$|^youtu\.be$/;

/** Removes tracking parameters from a YouTube link. Other text, and links to other sites, come back unchanged. */
export function cleanLink(text: string) {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return text;
  }
  if (!youtubeHost.test(url.hostname) || !trackingParams.some((name) => url.searchParams.has(name))) return text;
  for (const name of trackingParams) url.searchParams.delete(name);
  return url.href;
}

function cleanShareInputs() {
  for (const input of document.querySelectorAll<HTMLInputElement>('input#share-url')) {
    const clean = cleanLink(input.value);
    if (clean !== input.value) input.value = clean;
  }
}

function selectedText() {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
    const { selectionStart: start, selectionEnd: end } = active;
    if (start !== null && end !== null && end > start) return active.value.slice(start, end);
  }
  return document.getSelection()?.toString() ?? '';
}

export function mountCleanShareLinks() {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const timers = new Set<number>();

  // YouTube fills the share box a moment after it opens and refills it when "Start at" changes. It sets the
  // value property, which no observer sees, so check again shortly after each interaction.
  function soon() {
    cleanShareInputs();
    for (const delay of [50, 300, 1000]) {
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        cleanShareInputs();
      }, delay);
      timers.add(timer);
    }
  }
  for (const type of ['click', 'change', 'keyup']) document.addEventListener(type, soon, options);

  // The Copy button, Ctrl+C, and the player's "Copy video URL" all copy through a copy event.
  document.addEventListener('copy', (event) => {
    const text = selectedText();
    const clean = cleanLink(text);
    if (!text || clean === text || !event.clipboardData) return;
    event.clipboardData.setData('text/plain', clean);
    event.preventDefault();
  }, options);

  return () => {
    listeners.abort();
    for (const timer of timers) window.clearTimeout(timer);
    timers.clear();
  };
}
