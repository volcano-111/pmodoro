'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { defaultSettings } = require('./timer');

const RANGES = {
  focusMin: [1, 120],
  shortBreakMin: [1, 30],
  longBreakMin: [1, 60],
  longBreakEvery: [1, 10],
};

function defaultAppSettings() {
  return { ...defaultSettings(), sound: true };
}

function normalizeSettings(raw) {
  const out = defaultAppSettings();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;

  for (const [key, [lo, hi]] of Object.entries(RANGES)) {
    const value = raw[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      out[key] = Math.min(hi, Math.max(lo, Math.trunc(value)));
    }
  }
  if (typeof raw.autoStart === 'boolean') out.autoStart = raw.autoStart;
  if (typeof raw.sound === 'boolean') out.sound = raw.sound;
  return out;
}

function normalizeBounds(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { x, y, width, height } = raw;
  const nums = [x, y, width, height];
  if (!nums.every((n) => typeof n === 'number' && Number.isFinite(n))) return null;
  if (width <= 0 || height <= 0) return null;
  return { x, y, width, height };
}

function readData(filePath) {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // missing or corrupt file: fall back to defaults
  }
  return {};
}

function createSettingsStore({ filePath }) {
  const data = readData(filePath);
  let settings = normalizeSettings(data.settings);
  let windowBounds = normalizeBounds(data.windowBounds);
  let session = data.session && typeof data.session === 'object' && !Array.isArray(data.session)
    ? data.session
    : null;

  function write() {
    const payload = { version: 1, settings, windowBounds, session };
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2));
    fs.renameSync(tmp, filePath);
  }

  function get() {
    return { ...settings };
  }

  function update(partial) {
    const patch = partial && typeof partial === 'object' && !Array.isArray(partial) ? partial : {};
    settings = normalizeSettings({ ...settings, ...patch });
    write();
    return get();
  }

  function saveSession(next) {
    session = next && typeof next === 'object' && !Array.isArray(next) ? next : null;
    write();
  }

  function loadSession() {
    return session ? { ...session } : null;
  }

  function saveWindowBounds(bounds) {
    windowBounds = normalizeBounds(bounds);
    write();
  }

  function loadWindowBounds() {
    return windowBounds ? { ...windowBounds } : null;
  }

  return {
    get,
    update,
    saveSession,
    loadSession,
    saveWindowBounds,
    loadWindowBounds,
    flush: write,
  };
}

module.exports = { defaultAppSettings, normalizeSettings, createSettingsStore };
