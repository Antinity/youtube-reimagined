import { describe, expect, it } from 'vitest';
import { cleanPunctuation, cleanTitle, fixCapsTitle, isMostlyUppercase } from './title-cleaner.ts';

describe('fixCapsTitle', () => {
  it('converts ALL-CAPS titles to sentence case', () => {
    expect(fixCapsTitle('THE BEST VIDEO YOU WILL EVER SEE')).toBe('The best video you will ever see');
  });

  it('keeps short acronyms uppercase', () => {
    expect(fixCapsTitle('AI TAKES OVER THE USA IN GTA 6')).toBe('AI takes over the USA in GTA 6');
    expect(fixCapsTitle('NASA LAUNCHES NEW ROCKET')).toBe('NASA launches new rocket');
  });

  it('capitalizes after sentence punctuation', () => {
    expect(fixCapsTitle('I CANT BELIEVE IT. WHAT A DAY!')).toBe('I cant believe it. What a day!');
  });

  it('keeps tokens with digits such as 4K', () => {
    expect(fixCapsTitle('WATCHING IN 4K ON MY RTX4090')).toBe('Watching in 4K on my RTX4090');
  });

  it('leaves mostly-normal titles alone, including caps words inside them', () => {
    const title = 'Why this is the BEST phone I have ever used';
    expect(isMostlyUppercase(title)).toBe(false);
    expect(fixCapsTitle(title)).toBe(title);
  });

  it('ignores titles with too few letters or no cased letters', () => {
    expect(fixCapsTitle('GTA')).toBe('GTA');
    expect(fixCapsTitle('日本語のタイトル')).toBe('日本語のタイトル');
  });
});

describe('cleanPunctuation', () => {
  it('collapses repeated ! and ?', () => {
    expect(cleanPunctuation('Wow!!! Really???')).toBe('Wow! Really?');
    expect(cleanPunctuation('What?!?!')).toBe('What?!');
  });

  it('removes emoji runs and extra spaces', () => {
    expect(cleanPunctuation('🔥🔥 Big news 😱 now 👍🏽')).toBe('Big news now');
    expect(cleanPunctuation('Hello 🇺🇸 world')).toBe('Hello world');
  });

  it('keeps single punctuation and never returns an empty title', () => {
    expect(cleanPunctuation('Is it? Yes!')).toBe('Is it? Yes!');
    expect(cleanPunctuation('🔥🔥🔥')).toBe('🔥🔥🔥');
  });
});

describe('cleanTitle', () => {
  it('applies only the enabled fixes', () => {
    const title = 'THIS IS AMAZING!!! 🔥';
    expect(cleanTitle(title, { fixCaps: true, cleanPunctuation: false })).toBe('This is amazing!!! 🔥');
    expect(cleanTitle(title, { fixCaps: false, cleanPunctuation: true })).toBe('THIS IS AMAZING!');
    expect(cleanTitle(title, { fixCaps: true, cleanPunctuation: true })).toBe('This is amazing!');
    expect(cleanTitle(title, { fixCaps: false, cleanPunctuation: false })).toBe(title);
  });
});
