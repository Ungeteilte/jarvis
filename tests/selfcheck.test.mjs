// v0.13 – kurze Prüfung und der eine 15-Minuten-Auftrag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStore, createMemoryAdapter } from '../js/core/storage.js';
import {
  SELF_CHECK_INTERVAL_MIN, SELF_CHECK_WORK, evaluateSelfCheck, formatSelfCheckStatus,
  normalizeSelfCheck, performSelfCheck, selfCheckPlan, selfCheckReply
} from '../js/core/selfcheck.js';
import { loadSettings, saveSettings } from '../js/core/settings.js';

const NOW = Date.parse('2026-11-30T10:00:00Z');
const future = new Date(NOW + 3600_000).toISOString();

test('Plan: ein Name, Schalter, Intervall mindestens 15 Minuten', () => {
  const on = selfCheckPlan({ selfCheck: { enabled: true, intervalMin: 5 } });
  assert.deepEqual(on.names, [SELF_CHECK_WORK]);
  assert.equal(on.uniqueName, 'jarvis-self-check');
  assert.equal(new Set(on.names).size, 1);
  assert.ok(on.intervalMin >= 15);
  assert.equal(on.intervalMin, SELF_CHECK_INTERVAL_MIN);
  const off = selfCheckPlan({ selfCheck: { enabled: false } });
  assert.deepEqual(off.names, []);
  assert.equal(off.enabled, false);
  assert.equal(normalizeSelfCheck({ intervalMin: 1 }).intervalMin, 15);
  const store = createStore(createMemoryAdapter());
  assert.equal(loadSettings(store).selfCheck.enabled, true);
  saveSettings(store, { selfCheck: { enabled: false } });
  assert.equal(loadSettings(store).selfCheck.enabled, false);
  assert.equal(loadSettings(store).selfCheck.intervalMin >= 15, true);
});

test('Selbstprüfung: Problem und kein Problem, kein Fehlalarm', () => {
  const fine = evaluateSelfCheck({
    storageOk: true, remindersReadable: true,
    reminders: [{ id: 7, at: future, text: 'Müll', done: false }],
    scheduledIds: null, lastError: null, now: NOW
  });
  assert.equal(fine.ok, true);
  assert.equal(fine.notify, false);
  assert.equal(fine.onTime, false);

  const unknownList = evaluateSelfCheck({
    storageOk: true, remindersReadable: true,
    reminders: [{ id: 7, at: future, text: 'Müll' }],
    scheduledIds: null, now: NOW
  });
  assert.equal(unknownList.ok, true, 'unbekannte Alarmliste ist kein Fehlalarm');

  const storage = evaluateSelfCheck({ storageOk: false, remindersReadable: true, reminders: [], now: NOW });
  assert.equal(storage.ok, false);
  assert.equal(storage.notify, true);
  assert.equal(storage.problems[0].code, 'storage');
  const again = evaluateSelfCheck({ storageOk: false, remindersReadable: true, reminders: [], alreadyNotified: storage.signature, now: NOW });
  assert.equal(again.ok, false);
  assert.equal(again.notify, false, 'dasselbe Problem nicht noch einmal melden');

  const missing = evaluateSelfCheck({
    storageOk: true, remindersReadable: true,
    reminders: [{ id: 7, at: future, text: 'Müll' }, { id: 8, at: new Date(NOW - 1000).toISOString(), text: 'alt' }],
    scheduledIds: [], now: NOW
  });
  assert.equal(missing.ok, false);
  assert.match(missing.problems[0].text, /nicht mehr vorhanden/);

  const err = evaluateSelfCheck({
    storageOk: true, remindersReadable: true, reminders: [],
    lastError: { open: true, code: 'reminder', text: 'Die Erinnerung ließ sich nicht planen.' }, now: NOW
  });
  assert.equal(err.ok, false);
  assert.match(err.problems.map((p) => p.code).join(','), /last-error/);
  const closed = evaluateSelfCheck({
    storageOk: true, remindersReadable: true, reminders: [],
    lastError: { open: false, code: 'reminder', text: 'alt' }, now: NOW
  });
  assert.equal(closed.ok, true);

  const store = createStore(createMemoryAdapter());
  store.set('reminders', [{ id: 3, at: future, text: 'Tee' }]);
  const ran = performSelfCheck(store, { now: NOW });
  assert.equal(ran.ok, true);
  assert.equal(ran.notify, false);
  assert.equal(store.get('selfcheckProbe', null), null);
  const said = selfCheckReply('Hast du geprüft?', ran.state);
  assert.match(said.text, /Zuletzt geprüft/);
  assert.match(said.text, /nicht, pünktlich geprüft/);
  assert.equal(formatSelfCheckStatus({}).includes('pünktlich geprüft zu haben'), true);
  assert.equal(selfCheckReply('Wie spät ist es?', ran.state), null);

  store.set('reminders-broken', 'x');
  const broken = createStore(createMemoryAdapter({ 'jarvis.reminders': '{kaputt' }));
  const bad = performSelfCheck(broken, { now: NOW });
  assert.equal(bad.ok, false);
  assert.equal(bad.notify, true);
});

test('Android: ein eindeutiger Auftrag, kein Vordergrunddienst, Schalter', () => {
  const scheduler = readFileSync('android/android/app/src/main/java/com/jarvis/assistant/selfcheck/SelfCheckScheduler.java', 'utf8');
  const rules = readFileSync('android/android/app/src/main/java/com/jarvis/assistant/selfcheck/SelfCheckRules.java', 'utf8');
  const worker = readFileSync('android/android/app/src/main/java/com/jarvis/assistant/selfcheck/SelfCheckWorker.java', 'utf8');
  const manifest = readFileSync('android/android/app/src/main/AndroidManifest.xml', 'utf8');
  const html = readFileSync('index.html', 'utf8');
  assert.equal((scheduler.match(/enqueueUniquePeriodicWork/g) || []).length, 1);
  assert.match(scheduler, /SelfCheckRules\.WORK/);
  assert.match(rules, /jarvis-self-check/);
  assert.match(rules, /INTERVAL_MIN = 15/);
  assert.match(scheduler, /TimeUnit\.MINUTES/);
  assert.match(scheduler, /normalizeInterval/);
  assert.doesNotMatch(worker, /startForeground/);
  assert.doesNotMatch(manifest, /selfcheck\.SelfCheck/);
  assert.match(html, /id="set-selfcheck"/);
  assert.match(html, /Samsung kann sie später ausführen/);
  assert.match(readFileSync('android/android/app/src/main/java/com/jarvis/assistant/MainActivity.java', 'utf8'), /SelfCheckScheduler\.ensure/);
});
