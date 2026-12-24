/**
 * Every colour in the app, by the job it does. tests/palette.test.ts checks that all text on
 * these is readable (4.5:1 or better) in light and dark.
 */
export const Colors = {
  light: {
    text: '#12191D',
    textSecondary: '#4F5B63',
    /** The page, the groups on it, and the fields inside those. */
    background: '#F1F4F5',
    card: '#FFFFFF',
    field: '#EDF1F3',
    border: '#D5DCE0',
    /** Main buttons and the current tab only, so it always means "act here" or "you are here". */
    accent: '#0B5C7A',
    onAccent: '#FFFFFF',
    /** Quieter buttons and chosen options. */
    soft: '#D5E9F1',
    onSoft: '#083F54',
    danger: '#B3261E',
    dangerSoft: '#FBE4E1',
    /** Balance bars. Blue and orange stay apart for colour-blind people; words always say which is which. */
    ahead: '#1B6FA8',
    behind: '#C4600F',
    /** Reports: what you spent alone, and your part of household bills. Always named beside them. */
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
    accent: '#7CC8E4',
    onAccent: '#00303F',
    soft: '#143F50',
    onSoft: '#C5E9F6',
    danger: '#FFB4AB',
    dangerSoft: '#4A1F1B',
    ahead: '#338CED',
    behind: '#D9782F',
    own: '#9887EF',
    shared: '#00A888',
  },
} as const;

/**
 * One colour per person, in the order they joined. The order matters: neighbours were checked to
 * stay apart for colour-blind people. A ninth person is grey rather than a repeat of somebody else.
 */
export const PeopleColors = {
  light: ['#257DE0', '#F47230', '#00B894', '#F2A600', '#EE7FAC', '#008A17', '#6A4CE2', '#EC4647'],
  dark: ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23', '#9887EF', '#EB6263'],
} as const;
export const ExtraPersonColor = { light: '#66737B', dark: '#A9B7BF' } as const;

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
