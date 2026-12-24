import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file: string) => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'));
const { expo } = read('app.json');
const { build } = read('eas.json');

/** What was built into the apps of this version. An update cannot change any of it. */
const built = { version: '1.1.0', hash: '7f4b2acd080f187f' };

/** Every setting of the app, and the exact version of every package that comes with native code. */
function nativeParts() {
  const { version: _, ...settings } = expo;
  const packages = Object.entries<{ version: string; dev?: boolean }>(read('package-lock.json').packages)
    .filter(([path, p]) => !p.dev && /^node_modules\/(@expo\/ui|expo|expo-[^/]+|react-native|react-native-[^/]+)$/.test(path))
    .map(([path, p]) => `${path}@${p.version}`);
  assert.ok(packages.length > 20);
  return createHash('sha256').update(JSON.stringify([settings, packages.sort()])).digest('hex').slice(0, 16);
}

test('native parts only change together with the version', () => {
  // An update that needs something the installed app lacks would crash it. If this fails, raise "version" in app.json,
  // put it and the new hash above, and build a new APK. Updates then only go to that one.
  assert.deepEqual({ version: expo.version, hash: nativeParts() }, built);
});

test('each kind of build gets its own updates, for this project', () => {
  assert.deepEqual(expo.runtimeVersion, { policy: 'appVersion' });
  assert.equal(expo.updates.url, `https://u.expo.dev/${expo.extra.eas.projectId}`);
  for (const kind of ['preview', 'production']) assert.equal(build[kind].channel, kind);
});
