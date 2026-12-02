export interface TitleCleanerOptions {
  fixCaps: boolean;
  cleanPunctuation: boolean;
}

// Short ordinary words. In an ALL-CAPS title these are lowercased, while other words of up to four
// letters (AI, USA, GTA, NASA) are assumed to be acronyms and stay uppercase.
const commonWords = new Set(`a an the and or but nor for so yet as at by in of on to up if is it be do go no me my we he
  she you his her its our out off new now how why who what when where this that these those with from into over than
  then them they your are was were has had have not can will just all any one two get got let say see use way day
  top best big hot old low fast best most more less very much many some only also still even ever last next
  full free live real true full real first after before about again here there been being does done did make made
  like look love need want take time year week must than back down over into good bad cant dont wont isnt didnt will with your what when then them they this that from have been does done make made ever best worst only once ones each both else such same` .split(/\s+/));

const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]+/gu;
const word = /[\p{L}\p{N}][\p{L}\p{N}'’]*/gu;

function letterCounts(text: string) {
  const upper = text.match(/\p{Lu}/gu)?.length ?? 0;
  const lower = text.match(/\p{Ll}/gu)?.length ?? 0;
  return { upper, lower };
}

/** True when most cased letters are uppercase and there are enough letters to judge. */
export function isMostlyUppercase(title: string) {
  const { upper, lower } = letterCounts(title);
  return upper + lower >= 4 && upper / (upper + lower) >= 0.7;
}

/** Converts an ALL-CAPS title to sentence case; titles that are not mostly uppercase are unchanged. */
export function fixCapsTitle(title: string) {
  if (!isMostlyUppercase(title)) return title;
  let sentenceStart = true;
  let last = 0;
  let result = '';
  for (const match of title.matchAll(word)) {
    const token = match[0];
    const start = match.index;
    const between = title.slice(last, start);
    if (/[.!?:]\s*$/.test(between) || /[.!?:]\s+["'“‘(]*$/.test(between)) sentenceStart = true;
    last = start + token.length;
    result += between;

    let next = token;
    const hasDigit = /\p{N}/u.test(token);
    const letters = token.replace(/[^\p{L}]/gu, '');
    const isAcronym = !hasDigit && letters.length >= 2 && letters.length <= 4 && token === token.toUpperCase()
      && !commonWords.has(token.toLowerCase());
    if (token === 'I' || /^I['’]/.test(token)) next = token.toUpperCase().slice(0, 1) + token.slice(1).toLowerCase();
    else if (hasDigit && letters.length && token === token.toUpperCase() && token.length <= 8) next = token;
    else if (isAcronym && !sentenceStart) next = token;
    else if (isAcronym && sentenceStart) next = token;
    else {
      next = token.toLowerCase();
      if (sentenceStart) next = next.charAt(0).toUpperCase() + next.slice(1);
    }
    sentenceStart = false;
    result += next;
  }
  return result + title.slice(last);
}

/** Collapses repeated !/? and removes emoji, keeping the title readable. Never returns an empty string. */
export function cleanPunctuation(title: string) {
  const cleaned = title
    .replace(emoji, ' ')
    .replace(/[!?]{2,}/g, (run) => (/^!+$/.test(run) ? '!' : /^\?+$/.test(run) ? '?' : '?!'))
    .replace(/([.…])\1{3,}/g, '$1$1$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([!?.,:;])/g, '$1')
    .trim();
  return cleaned || title;
}

export function cleanTitle(title: string, options: TitleCleanerOptions) {
  let result = title;
  if (options.cleanPunctuation) result = cleanPunctuation(result);
  if (options.fixCaps) result = fixCapsTitle(result);
  return result;
}
