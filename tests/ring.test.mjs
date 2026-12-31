import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import {
  SLOTS, MAX_GROUP, GEOMETRY, ICON_NAMES, DEFAULT_SLOTS, DEFAULT_LOOK, defaults, parseRing, readRing,
  describe, keyboardStep, keyboardEnterGroup, keyboardBack, slotAngle, subAngle, slotPath, subPath, pick, chosen, centreFor, labelPlace, sendKeys,
} from '../shell/logic/ring.mjs';
import { canonical } from '../shell/logic/keys.mjs';

const at = (angle, radius) => [radius * Math.cos(angle), radius * Math.sin(angle)];
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

test('the ring it ships with is valid, and `edit` writes the same one', () => {
  assert.equal(DEFAULT_SLOTS.length, SLOTS);
  assert.deepEqual(plain(parseRing(plain(defaults))), plain(defaults));
  assert.deepEqual(plain(readRing(read('shell/ring.default.json'))), plain(defaults));
  assert.deepEqual(plain(parseRing({})), plain(defaults));
});

test('the example in examples/ is valid', () => {
  const slots = readRing(read('examples/ring.json')).slots;
  assert.deepEqual([...new Set(slots.filter(Boolean).flatMap(item => [item, ...(item.items || [])]).map(item => item.kind))].sort(), ['app', 'command', 'group', 'keys']);
});

test('every icon name has its file, and every file its name', () => {
  assert.deepEqual(readdirSync(new URL('../shell/icons/', import.meta.url)).sort(), ICON_NAMES.map(name => name + '.svg').sort());
  for (const slot of DEFAULT_SLOTS.filter(Boolean))
    assert.ok(existsSync(new URL('../shell/icons/' + describe(slot, false).icon, import.meta.url)));
});

test('the document keeps eight places and rejects junk', () => {
  const doc = parseRing({ slots: [{ kind: 'app', id: 'org.gnome.Nautilus.desktop' }, null,
    { kind: 'command', command: 'kitty -e htop', label: 'Top', icon: 'code' }, { kind: 'keys', combo: 'ctrl+shift+t', label: '' }] });
  assert.equal(doc.slots.length, SLOTS);
  assert.equal(doc.slots[1], null);
  assert.equal(doc.slots[3].combo, 'Ctrl+Shift+T');
  assert.equal(doc.slots[7], null);
  for (const value of [[], null, { schemaVersion: 2 }, { slots: {} }, { slots: new Array(9).fill(null) },
    { slots: [{ kind: 'spell' }] }, { slots: [{ kind: 'app', id: '../x' }] }, { slots: [{ kind: 'app', id: '--help' }] },
    { slots: [{ kind: 'keys', combo: 'T' }] }, { slots: [{ kind: 'command', command: 'x'.repeat(5000) }] },
    { slots: [{ kind: 'group', items: [{ kind: 'group', items: [] }] }] },
    { slots: [{ kind: 'group', items: new Array(MAX_GROUP + 1).fill({ kind: 'command', command: 'x' }) }] }])
    assert.throws(() => parseRing(value), JSON.stringify(value).slice(0, 60));
  assert.throws(() => readRing('{'), /not valid JSON/);
});

test('the look is checked, and a missing one is the default', () => {
  assert.deepEqual(plain(parseRing({}).look), plain(DEFAULT_LOOK));
  assert.equal(parseRing({ look: { appearance: 'light', accent: '#aabbcc' }, slots: [] }).look.accent, '#aabbcc');
  for (const look of ['dark', [], { appearance: 'blue' }, { accent: 'red' }, { accent: 7 }])
    assert.throws(() => parseRing({ look }), JSON.stringify(look));
});

test('a piece is named and drawn from what it runs', () => {
  assert.equal(describe({ kind: 'command', command: 'kitty', label: '' }).label, 'kitty');
  assert.equal(describe({ kind: 'command', command: '', label: '' }).ready, false);
  assert.equal(describe({ kind: 'command', command: 'kitty', label: 'Terminal', icon: 'bolt' }).icon, 'bolt.svg');
  assert.equal(describe({ kind: 'keys', combo: 'Ctrl+Shift+T', label: '' }, true).label, 'Ctrl + Shift + T');
  assert.equal(describe({ kind: 'keys', combo: 'Ctrl+T', label: '' }, true).ready, true);
  assert.equal(describe({ kind: 'keys', combo: 'Ctrl+T', label: '' }, false).ready, false);
  assert.equal(describe({ kind: 'group', label: '', icon: 'apps', items: [] }).ready, false);
  assert.equal(describe(null).label, '');
});

test('only the direction picks a place; the middle picks nothing', () => {
  const slots = Array.from({ length: SLOTS }, () => ({ kind: 'command', command: 'x' }));
  assert.deepEqual(pick(3, -4, slots, -1), { slot: -1, sub: -1, group: -1 });
  for (let i = 0; i < SLOTS; i++)
    // Far past the ring a piece is still chosen: no need to stop on it.
    for (const radius of [GEOMETRY.dead + 2, GEOMETRY.iconRadius, GEOMETRY.outer, 600])
      assert.equal(pick(...at(slotAngle(i), radius), slots, -1).slot, i, i + ' at ' + radius);
  slots[2] = null;
  assert.equal(pick(...at(slotAngle(2), 80), slots, -1).slot, -1);
});

test('a group opens on its place and keeps the pointer on its second ring', () => {
  const slots = defaults.slots;
  const g = slots.findIndex(item => item && item.kind === 'group');
  const count = slots[g].items.length;
  assert.deepEqual(pick(...at(slotAngle(g), GEOMETRY.iconRadius), slots, -1), { slot: g, sub: -1, group: g });
  assert.equal(chosen({ slot: g, sub: -1, group: g }, slots), null, 'a group itself runs nothing');
  for (let i = 0; i < count; i++) {
    const picked = pick(...at(subAngle(g, i, count), GEOMETRY.subIconRadius), slots, g);
    assert.deepEqual(picked, { slot: g, sub: i, group: g });
    assert.equal(chosen(picked, slots), slots[g].items[i]);
  }
  // Back inside the first ring a neighbour is chosen and the group closes.
  assert.equal(pick(...at(slotAngle(g - 1), GEOMETRY.iconRadius), slots, g).slot, g - 1);
  // Far outside the fan nothing of the group is chosen, and it stays open.
  assert.deepEqual(pick(...at(slotAngle(g) + Math.PI, GEOMETRY.subIconRadius), slots, g), { slot: g, sub: -1, group: g });
});

test('pieces are closed paths, and the ring stays on the screen', () => {
  for (let i = 0; i < SLOTS; i++) assert.match(slotPath(i), /^M [-\d. ]+.* Z$/);
  assert.match(subPath(1, 0, 5), /^M [-\d. ]+.* Z$/);
  const reach = GEOMETRY.subOuter;
  assert.deepEqual(centreFor(960, 540, 1920, 1080), { x: 960, y: 540 });
  for (const [x, y] of [[0, 0], [1919, 0], [0, 1079], [1919, 1079], [5, 500]]) {
    const centre = centreFor(x, y, 1920, 1080);
    assert.ok(centre.x >= reach && centre.x <= 1920 - reach && centre.y >= reach && centre.y <= 1080 - reach, x + ',' + y);
  }
  assert.deepEqual(centreFor(10, 10, 300, 200), { x: 150, y: 100 });
  assert.deepEqual([0, 2, 4, 6].map(i => labelPlace(slotAngle(i), GEOMETRY.outer).side), ['above', 'right', 'below', 'left']);
});

test('keys to press become modifiers and a key code', () => {
  assert.equal(canonical('shift+ctrl+?'), 'Ctrl+Shift+/');
  assert.deepEqual(sendKeys('Ctrl+Shift+T'), { mods: 'CTRL SHIFT', key: 'code:28' });
  assert.deepEqual(sendKeys('Alt+F4'), { mods: 'ALT', key: 'code:70' });
  for (const combo of ['', 'T', 'Super', 'Super+NoSuchKey']) assert.equal(sendKeys(combo), null, combo);
});

test('pointer jitter in a piece preserves all three choice coordinates', () => {
  const centre = pick(0, 0, DEFAULT_SLOTS, -1);
  const a = pick(0, -70, DEFAULT_SLOTS, -1);
  for (let dx = -10; dx <= 10; dx++) {
    for (let dy = -100; dy <= -60; dy += 5)
      assert.deepEqual(pick(dx, dy, DEFAULT_SLOTS, a.group), a);
  }
  assert.notDeepEqual(a, centre);
  assert.deepEqual(pick(1, 1, DEFAULT_SLOTS, -1), centre);
});

test('keyboard skips unavailable actions while preserving compass positions', () => {
  const slots = parseRing({ slots: [
    { kind: 'keys', combo: 'Ctrl+C' },
    null,
    { kind: 'command', command: '' },
    { kind: 'group', items: [{ kind: 'keys', combo: 'Ctrl+V' }] },
    { kind: 'group', items: [{ kind: 'keys', combo: 'Ctrl+X' }, { kind: 'command', command: 'synthetic' }, { kind: 'command', command: '' }] },
    { kind: 'app', id: 'fixture.desktop' }
  ] }).slots;
  const none = { slot: -1, sub: -1, group: -1 };
  const group = { slot: 4, sub: -1, group: 4 };
  assert.deepEqual(keyboardStep(none, slots, 1, false), group);
  assert.deepEqual(keyboardStep(none, slots, -1, false), { slot: 5, sub: -1, group: -1 });
  assert.deepEqual(keyboardStep(none, slots, 1, true), { slot: 0, sub: -1, group: -1 });
  const child = keyboardEnterGroup(group, slots, false);
  assert.deepEqual(child, { slot: 4, sub: 1, group: 4 });
  assert.deepEqual(keyboardStep(child, slots, 1, false), child);
  assert.deepEqual(keyboardStep(child, slots, -1, true), { slot: 4, sub: 0, group: 4 });
  assert.deepEqual(keyboardBack(child, slots), group);
  assert.deepEqual(keyboardStep(group, slots, 1, false), { slot: 5, sub: -1, group: -1 });
  assert.deepEqual(keyboardStep(child, new Array(8).fill(null), 1, false), none);
  assert.deepEqual(keyboardBack(child, new Array(8).fill(null)), none);
  assert.deepEqual(keyboardEnterGroup(group, new Array(8).fill(null), false), group);
});
