import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Colors, contrast, ExtraPersonColor, PeopleColors, textOn } from '../src/constants/palette.ts';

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
  ['danger', 'background'],
  ['danger', 'card'],
  ['danger', 'dangerSoft'],
] as const;

for (const mode of ['light', 'dark'] as const) {
  test(`all text is readable in ${mode} mode`, () => {
    for (const [text, surface] of pairs) {
      const ratio = contrast(Colors[mode][text], Colors[mode][surface]);
      assert.ok(ratio >= 4.5, `${text} on ${surface} is only ${ratio.toFixed(2)}:1`);
    }
    for (const color of [...PeopleColors[mode], ExtraPersonColor[mode]]) {
      assert.ok(contrast(textOn(color), color) >= 4.5, `initials on ${color}`);
    }
  });

  test(`chart bars stand out in ${mode} mode`, () => {
    for (const bar of ['ahead', 'behind', 'own', 'shared', 'danger', 'onSoft'] as const) assert.ok(contrast(Colors[mode][bar], Colors[mode].card) >= 3, bar);
  });
}

test('contrast is measured the standard way', () => {
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#FFFFFF', '#FFFFFF'), 1);
});
