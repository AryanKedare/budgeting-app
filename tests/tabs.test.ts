import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const folder = join(import.meta.dirname, '../src/app/household/[id]');
const pages = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));

// A phone's tab bar opens a tab by name, without the household in its address. Browsers do not show the mistake.
test('pages in a household take its id from the tabs, not from their own address', () => {
  assert.ok(pages.length > 10);
  const wrong = pages.filter((f) => /use(Local|Global)SearchParams<\{[^}]*\bid\b/.test(readFileSync(join(folder, f), 'utf8')));
  assert.deepEqual(wrong, []);
});
