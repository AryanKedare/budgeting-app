import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contrast, ExtraPersonColor, Glow, heroEnd, Palettes, PeopleColors, textOn, Tones, Vivid } from '../src/constants/palette.ts';

const pairs = [
  ['text', 'background'],
  ['text', 'card'],
  ['text', 'field'],
  ['textSecondary', 'background'],
  ['textSecondary', 'card'],
  ['textSecondary', 'field'],
  ['accent', 'background'],
  ['accent', 'card'],
  ['onAccent', 'accent'],
  ['onSoft', 'soft'],
  ['onFloating', 'floating'],
  ['onHero', 'hero'],
  ['onHeroQuiet', 'hero'],
  ['danger', 'background'],
  ['danger', 'card'],
  ['danger', 'dangerSoft'],
] as const;

for (const platform of ['ios', 'android', 'web'] as const) for (const mode of ['light', 'dark'] as const) {
  const colors = Palettes[platform][mode];
  test(`all text is readable in ${mode} mode on ${platform}`, () => {
    for (const [text, surface] of pairs) {
      const ratio = contrast(colors[text], colors[surface]);
      assert.ok(ratio >= 4.5, `${text} on ${surface} is only ${ratio.toFixed(2)}:1`);
    }
    for (const color of [...PeopleColors[mode], ExtraPersonColor[mode]]) {
      assert.ok(contrast(textOn(color), color) >= 4.5, `initials on ${color}`);
    }
  });

  test(`text and icons are readable on every coloured tile and card on ${platform}, ${mode}`, () => {
    for (const tone of Object.values(Tones[platform])) assert.ok(contrast(Palettes[platform].light.text, tone) >= 4.5, tone);
  });

  test(`boxes and circles without a fill can be seen in ${mode} mode on ${platform}`, () => {
    assert.ok(contrast(colors.outline, colors.card) >= 3);
  });

  test(`chart bars stand out in ${mode} mode on ${platform}`, () => {
    for (const bar of ['ahead', 'behind', 'own', 'shared', 'danger', 'onSoft'] as const) assert.ok(contrast(colors[bar], colors.card) >= 3, bar);
  });
}

test('text is readable on every part of the website\'s background and of the bold panel', () => {
  const colors = Palettes.web.light;
  for (const glow of Object.values(Glow)) {
    for (const text of ['text', 'textSecondary', 'accent', 'danger'] as const) assert.ok(contrast(colors[text], glow) >= 4.5, `${text} on ${glow}`);
  }
  for (const panel of Object.values(Vivid)) assert.ok(contrast(colors.text, panel) >= 4.5, panel);
  for (const text of [colors.onHero, colors.onHeroQuiet]) assert.ok(contrast(text, heroEnd) >= 4.5, text);
});

test('contrast is measured the standard way', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#FFFFFF', '#FFFFFF'), 1);
});
