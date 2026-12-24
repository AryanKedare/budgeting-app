/**
 * Every colour in the app, by the job it does. Each platform has its own surfaces: Apple's grouped
 * greys on iPhone, Material 3 roles on Android. The accent is the same blue-green everywhere.
 * tests/palette.test.ts checks that all text on these is readable (4.5:1 or better) in light and dark.
 */
const web = {
  light: {
    text: '#12191D',
    textSecondary: '#4F5B63',
    /** The page, the groups on it, and the fields inside those. */
    background: '#F4F9FB',
    card: '#FFFFFF',
    field: '#F1F7F9',
    border: '#D3E0E6',
    /** Around things that have no fill of their own. */
    outline: '#6B7880',
    /** Main buttons and the current tab only, so it always means "act here" or "you are here". */
    accent: '#0B5C7A',
    onAccent: '#FFFFFF',
    /** Quieter buttons and chosen options. */
    soft: '#D5E9F1',
    onSoft: '#083F54',
    /** The floating button. */
    floating: '#0B5C7A',
    onFloating: '#FFFFFF',
    /** The one bold panel on Home, with where you stand. */
    hero: '#0B6C8C',
    onHero: '#FFFFFF',
    onHeroQuiet: '#DDF2F8',
    danger: '#B3261E',
    dangerSoft: '#FBE4E1',
    /** Balance bars. Blue and orange stay apart for colour-blind people; words always say which is which. */
    ahead: '#1B6FA8',
    behind: '#C4600F',
    /** Reports: what you spent alone, and your part of shared bills. Always named beside them. */
    own: '#6A4CE2',
    shared: '#00A07F',
  },
  dark: {
    text: '#EFF4F6',
    textSecondary: '#A9B7BF',
    background: '#0B1013',
    card: '#182025',
    field: '#242E34',
    border: '#2F3B42',
    outline: '#8A979F',
    accent: '#7CC8E4',
    onAccent: '#00303F',
    soft: '#143F50',
    onSoft: '#C5E9F6',
    floating: '#7CC8E4',
    onFloating: '#00303F',
    hero: '#0F4256',
    onHero: '#FFFFFF',
    onHeroQuiet: '#B5DBE9',
    danger: '#FFB4AB',
    dangerSoft: '#4A1F1B',
    ahead: '#338CED',
    behind: '#D9782F',
    own: '#9887EF',
    shared: '#00A888',
  },
};
type Palette = typeof web;

/** Apple's grouped backgrounds and labels. Secondary text is a step darker than Apple's, to stay readable. */
const ios: Palette = {
  light: {
    ...web.light,
    text: '#000000',
    textSecondary: '#636366',
    background: '#EFF6F9', // Apple's grouped grey, with a little of our blue
    card: '#FFFFFF',
    field: '#EFF3F5',
    border: '#D1D1D6',
    outline: '#8E8E93',
    soft: '#DCEAF0',
    danger: '#C5162A',
    dangerSoft: '#FCE6E8',
  },
  dark: {
    ...web.dark,
    text: '#FFFFFF',
    textSecondary: '#AEAEB2',
    background: '#000000',
    card: '#1C1C1E',
    field: '#2C2C2E',
    border: '#38383A',
    outline: '#8E8E93',
    soft: '#173A48',
    danger: '#FF8A8C',
    dangerSoft: '#45191C',
  },
};

/** Material 3 roles for our accent: surface containers, secondary container, primary container for the floating button. */
const android: Palette = {
  light: {
    ...web.light,
    text: '#171C1F', // on surface
    textSecondary: '#40484C', // on surface variant
    background: '#E6F1F6', // surface container
    card: '#F8FBFE', // surface bright
    field: '#EAF2F7', // surface container low
    border: '#C0C8CD', // outline variant
    outline: '#7F8D96', // a step softer than Material's, still 3:1 on fields and cards
    accent: '#006685', // primary
    onAccent: '#FFFFFF',
    soft: '#CFE6F1', // secondary container
    onSoft: '#354A53',
    floating: '#BFE9FF', // primary container
    onFloating: '#004D65',
    danger: '#A81414',
    dangerSoft: '#FFDAD6', // error container
  },
  dark: {
    ...web.dark,
    text: '#DFE3E7',
    textSecondary: '#C0C8CD',
    background: '#0F1417', // surface
    card: '#1B2023', // surface container
    field: '#303539',
    border: '#40484C',
    outline: '#8A9297',
    accent: '#87D1F0',
    onAccent: '#003546',
    soft: '#364954',
    onSoft: '#D2E9F5',
    floating: '#004D65',
    onFloating: '#BFE9FF',
    danger: '#FFB4AB',
    dangerSoft: '#5C1512',
  },
};

export const Palettes = { ios, android, web };

/** Behind every page of the website: sky, peach and mint light from the corners. */
export const Glow = { sky: '#CDEAF4', peach: '#FFE4D1', mint: '#DDF3E9' } as const;

/** The welcome page's sheets and panels, which carry the ordinary text colour. */
export const Vivid = { stage: '#35B9D6', sun: '#FFC83D', coral: '#FF8D73', mint: '#7FDDB9', sky: '#9BDDF6', lilac: '#C3B8F8' } as const;

/**
 * Behind icons and on coloured cards, always with `text` on top. Strong on iPhone and the website, like
 * Apple's own list icons; Material's light container tones on Android.
 */
export const Tones = {
  ios: Vivid,
  android: { stage: '#A9E9FB', sun: '#FFDF93', coral: '#FFDAD0', mint: '#B4F1D6', sky: '#C9E6FF', lilac: '#E5DEFF' },
  web: Vivid,
} as const;
export type Tone = keyof typeof Vivid;

/** The bold panel on Home runs from `hero` to this. */
export const heroEnd = '#0C7480';

/**
 * One colour per person, in the order they joined. The order matters: neighbours were checked to
 * stay apart for colour-blind people. A ninth person is grey rather than a repeat of somebody else.
 */
export const PeopleColors = {
  light: ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'],
  dark: ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'],
} as const;
export const ExtraPersonColor = { light: '#66737B', dark: '#A9B7BF' } as const;

/**
 * One colour per part of your money, such as savings, in the order they were added. They follow `own`
 * and `shared` in the same bar, and all were checked together. Any more than these are grey.
 */
export const PartColors = {
  light: ['#F47230', '#257DE0', '#F2A600', '#EE7FAC', '#008A17'],
  dark: ['#E76624', '#338CED', '#D28E05', '#E24D8B', '#0AAC23'],
} as const;

const ink = '#0B1013';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white, whichever reads better on this colour. */
export const textOn = (color: string) => (contrast(color, ink) >= contrast(color, '#FFFFFF') ? ink : '#FFFFFF');
