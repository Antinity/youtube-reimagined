const genericLabels = /^(?:avatar|channel avatar|profile(?: picture| photo| image)?|image|photo|thumbnail|author|user)$/i;

export function isHandle(text: string) {
  return /^@[^\s@]+$/.test(text.trim());
}

/**
 * Picks a channel display name from DOM-visible strings (avatar alt text, aria-labels, titles).
 * Returns undefined when nothing looks like a real name, so the handle stays untouched.
 */
export function pickChannelName(handle: string, candidates: readonly (string | null | undefined)[]) {
  const bare = handle.trim().replace(/^@/, '').toLowerCase();
  for (const candidate of candidates) {
    const name = candidate?.replace(/\s+/g, ' ').trim();
    if (!name || name.length > 100 || name.startsWith('@') || genericLabels.test(name)) continue;
    if (name.toLowerCase() === bare || name.toLowerCase().includes(`@${bare}`)) continue;
    return name;
  }
  return undefined;
}
