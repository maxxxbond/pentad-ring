// The Ring: a round menu of your own actions that opens under the pointer.
// This module holds its config document (ring.json), its geometry and the rule that turns a pointer
// position into a choice. Qt-free; Ring.qml runs the choices and ring/RingView.qml draws them.
//
// Written for the QML JavaScript engine too: no object spread, no flat/flatMap, no `??`.
import { canonical } from './keys.mjs';
import * as Interaction from './interaction-v1.mjs';
import { SLOTS, MAX_GROUP } from './interaction-v1.mjs';
export { SLOTS, MAX_GROUP, GEOMETRY, slotAngle, subAngle, piecePath, slotPath, subPath,
  rimPath, pick, chosen, centreFor, labelPlace, keyboardBack } from './interaction-v1.mjs';

export const SCHEMA_VERSION = 1;
export const KINDS = Object.freeze(['app', 'command', 'keys', 'group']);
const APP_ID = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}$/;
const MAX_LABEL = 40;
const MAX_COMMAND = 400;

// The icons a group or a command can carry, by name; each is icons/<name>.svg.
export const ICON_NAMES = Object.freeze([
  'apps', 'capture', 'text', 'translate', 'tools', 'code', 'keyboard', 'folder', 'web',
  'link', 'star', 'bolt', 'music', 'image', 'video', 'chat', 'game', 'settings',
  'tune', 'power', 'lock', 'search', 'play', 'previous', 'next', 'volume', 'mute',
]);

function iconFile(name, fallback) {
  return (ICON_NAMES.indexOf(name) >= 0 ? name : fallback) + '.svg';
}

function freezeItem(item) {
  if (item && item.kind === 'group') return Object.freeze(Object.assign({}, item, { items: Object.freeze(item.items.map(freezeItem)) }));
  return item ? Object.freeze(Object.assign({}, item)) : null;
}

// What a new ring holds. Everything here is a plain command, so it works on any desktop; a program
// that is missing (playerctl, wpctl) only makes its own piece do nothing.
export const DEFAULT_SLOTS = Object.freeze([
  { kind: 'command', label: 'Home folder', icon: 'folder', command: 'xdg-open "$HOME"' },
  { kind: 'command', label: 'Web', icon: 'web', command: 'xdg-open https://duckduckgo.com' },
  { kind: 'group', label: 'Media', icon: 'music', items: [
    { kind: 'command', label: 'Previous', icon: 'previous', command: 'playerctl previous' },
    { kind: 'command', label: 'Play or pause', icon: 'play', command: 'playerctl play-pause' },
    { kind: 'command', label: 'Next', icon: 'next', command: 'playerctl next' }] },
  null,
  { kind: 'command', label: 'Edit this ring', icon: 'tune', command: 'pentad-ring edit' },
  null,
  { kind: 'group', label: 'Sound', icon: 'volume', items: [
    { kind: 'command', label: 'Quieter', icon: 'volume', command: 'wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-' },
    { kind: 'command', label: 'Mute', icon: 'mute', command: 'wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle' },
    { kind: 'command', label: 'Louder', icon: 'volume', command: 'wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+' }] },
  { kind: 'command', label: 'Lock screen', icon: 'lock', command: 'loginctl lock-session' },
].map(freezeItem));

export const APPEARANCES = Object.freeze(['auto', 'dark', 'light']);
export const DEFAULT_LOOK = Object.freeze({ appearance: 'auto', accent: '', reducedMotion: false });

export const defaults = Object.freeze({ schemaVersion: SCHEMA_VERSION, look: DEFAULT_LOOK, slots: DEFAULT_SLOTS });

function text(value, limit, what) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error('Invalid ring ' + what);
  const clean = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if (clean.length > limit) throw new Error('Ring ' + what + ' is too long');
  return clean;
}

function parseItem(input, nested) {
  if (input === null || input === undefined) return null;
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid ring piece');
  const kind = input.kind;
  if (kind === 'app') {
    if (typeof input.id !== 'string' || !APP_ID.test(input.id)) throw new Error('Invalid ring app');
    return { kind: kind, id: input.id };
  }
  if (kind === 'command') {
    const command = text(input.command, MAX_COMMAND, 'command');
    const out = { kind: kind, command: command, label: text(input.label, MAX_LABEL, 'label') };
    const icon = text(input.icon, 32, 'icon');
    if (icon && ICON_NAMES.indexOf(icon) >= 0) out.icon = icon;
    return out;
  }
  if (kind === 'keys') {
    const combo = input.combo === '' || input.combo === undefined ? '' : canonical(input.combo);
    if (input.combo && !combo) throw new Error('Invalid ring keys');
    const keysIcon = text(input.icon, 32, 'icon');
    return { kind: kind, combo: combo, label: text(input.label, MAX_LABEL, 'label'), icon: ICON_NAMES.indexOf(keysIcon) >= 0 ? keysIcon : 'keyboard' };
  }
  if (kind === 'group') {
    if (nested) throw new Error('A ring group cannot hold a group');
    const items = input.items === undefined ? [] : input.items;
    if (!Array.isArray(items) || items.length > MAX_GROUP) throw new Error('Invalid ring group');
    const out = { kind: kind, label: text(input.label, MAX_LABEL, 'label'),
      items: items.map(function(item) { return parseItem(item, true); }).filter(function(item) { return item !== null; }) };
    const icon = text(input.icon, 32, 'icon');
    out.icon = icon && ICON_NAMES.indexOf(icon) >= 0 ? icon : 'apps';
    return out;
  }
  throw new Error('Unknown ring piece');
}

// { appearance, accent, reducedMotion }; accent '' is the built-in one of the appearance.
function parseLook(input) {
  if (input === undefined) return Object.assign({}, DEFAULT_LOOK);
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid ring look');
  const appearance = input.appearance === undefined ? DEFAULT_LOOK.appearance : input.appearance;
  if (APPEARANCES.indexOf(appearance) < 0) throw new Error('Ring appearance must be auto, dark or light');
  const accent = input.accent === undefined ? '' : input.accent;
  if (typeof accent !== 'string' || (accent !== '' && !/^#[0-9a-f]{6}$/i.test(accent))) throw new Error('Ring accent must be a colour like #869677');
  return { appearance: appearance, accent: accent, reducedMotion: input.reducedMotion === true };
}

// { schemaVersion: 1, look, slots: [piece | null x 8] }. A document without `slots` is a new ring.
export function parseRing(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Ring must be an object');
  if (input.schemaVersion !== undefined && input.schemaVersion !== SCHEMA_VERSION) throw new Error('Unsupported ring version');
  const look = parseLook(input.look);
  if (input.slots === undefined) return { schemaVersion: SCHEMA_VERSION, look: look, slots: DEFAULT_SLOTS.slice() };
  if (!Array.isArray(input.slots) || input.slots.length > SLOTS) throw new Error('Invalid ring');
  const slots = input.slots.map(function(item) { return parseItem(item, false); });
  while (slots.length < SLOTS) slots.push(null);
  return { schemaVersion: SCHEMA_VERSION, look: look, slots: slots };
}

// The text of ring.json as a document. Throws with a reason a person can act on.
export function readRing(source) {
  let input;
  try {
    input = JSON.parse(source);
  } catch (error) {
    throw new Error('ring.json is not valid JSON: ' + error.message);
  }
  return parseRing(input);
}

// How a piece shows: { label, icon, ready }. `icon` is a file under icons/, or '' for an app, whose
// icon the view takes from its desktop entry. `ready` is false for a piece that cannot run: an empty
// command, or a key combination where the compositor cannot press keys (`sendsKeys` false).
export function describe(item, sendsKeys) {
  if (!item) return { label: '', icon: '', ready: false };
  if (item.kind === 'app') return { label: item.id.replace(/\.desktop$/, ''), icon: '', ready: true };
  if (item.kind === 'command') return { label: item.label || item.command, icon: iconFile(item.icon, 'code'), ready: item.command !== '' };
  if (item.kind === 'keys')
    return { label: item.label || item.combo.split('+').join(' + '), icon: iconFile(item.icon, 'keyboard'),
      ready: sendsKeys === true && sendKeys(item.combo) !== null };
  return { label: item.label || 'Group', icon: iconFile(item.icon, 'apps'), ready: item.items.length > 0 };
}

// Host policy: standalone Ring knows which actions its compositor can run.
export function keyboardStep(choice, slots, by, sendsKeys) {
  return Interaction.keyboardStep(choice, slots, by, item => describe(item, sendsKeys).ready);
}
export function keyboardEnterGroup(choice, slots, sendsKeys) {
  return Interaction.keyboardEnterGroup(choice, slots, item => describe(item, sendsKeys).ready);
}

// The Hyprland arguments that press `combo` in the focused window: { mods: 'CTRL SHIFT', key: 'code:55' }.
// Keys are sent by position (X keycode), so they work on any keyboard layout.
const SEND_CODES = { Space: 65, Tab: 23, Escape: 9, Backspace: 22, Return: 36, Enter: 36, Insert: 118, Delete: 119,
  Print: 107, Home: 110, End: 115, Left: 113, Right: 114, Up: 111, Down: 116, PageUp: 112, PageDown: 117,
  '-': 20, '=': 21, '[': 34, ']': 35, ';': 47, '\'': 48, '`': 49, '\\': 51, ',': 59, '.': 60, '/': 61 };
'1234567890'.split('').forEach(function(digit, index) { SEND_CODES[digit] = 10 + index; });
'QWERTYUIOP'.split('').forEach(function(letter, index) { SEND_CODES[letter] = 24 + index; });
'ASDFGHJKL'.split('').forEach(function(letter, index) { SEND_CODES[letter] = 38 + index; });
'ZXCVBNM'.split('').forEach(function(letter, index) { SEND_CODES[letter] = 52 + index; });
[67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 95, 96].forEach(function(code, index) { SEND_CODES['F' + (index + 1)] = code; });

export function sendKeys(combo) {
  const value = canonical(combo);
  if (!value) return null;
  const parts = value.split('+');
  const key = parts.pop();
  if (!Object.prototype.hasOwnProperty.call(SEND_CODES, key)) return null;
  return { mods: parts.map(function(mod) { return mod.toUpperCase(); }).join(' '), key: 'code:' + SEND_CODES[key] };
}
