// Einstellungsseite: Formular befüllen, auslesen, Buttons verdrahten.
import { $, fillVoiceSelect, toast, renderKeyHint } from './view.js';
import { PROVIDERS, loadSettings, saveSettings, resolveProvider } from '../core/settings.js';
import { loadPersona, savePersona, sortVoices, previewSentence, sanitizeName, effectiveRate } from '../core/persona.js';
import { askAI, listModels } from '../core/ai.js';
import { loadNotes } from '../core/skills.js';
import { loadMemory, addMemory, updateMemory, removeMemory, clearMemory, migrateNotes, exportMemory, importMemory, KATEGORIE_LABELS } from '../core/memory.js';
import {
  loadArchive, addArchive, updateArchive, removeArchive, importArchive, buildArchiveFile,
  FAECHER, FACH_LABELS, STATUS, QUELLEN, QUELLE_LABELS, fachLabel
} from '../core/archive.js';
import { PREF_OPTIONS, PREF_LABELS } from '../core/prefs.js';
import { LISTEN_GUIDE } from '../core/listen-launch.js';
import { ACCENTS, DEFAULT_APPEARANCE, normalizeAppearance } from '../core/appearance.js';
import { applyAppearance, storeBgImageFromFile, clearBgImage, loadBgImage, contrastInfo } from './appearance.js';
import { EVENT_LEAD_OPTIONS, normalizeEventRemindersConfig } from '../core/event-reminders.js';
import { formatSelfCheckStatus, normalizeSelfCheck } from '../core/selfcheck.js';
import { GAP_OPTIONS, LATEST_OPTIONS, RESSORTS, RESSORT_IDS, loadBriefingState, resolveCoords, normalizeBriefingConfig, EVENING_START_OPTIONS, normalizeEveningConfig, WEEKLY_HOUR_OPTIONS, normalizeWeeklyConfig } from '../core/briefing/index.js';

export function createSettingsView({ store, tts, device = null, onSaved, onClearChat, onTestBriefing, onTestEvening, onTestWeekly }) {
  const f = {
    provider: $('#set-provider'), baseurl: $('#set-baseurl'), rowBase: $('#row-baseurl'),
    apikey: $('#set-apikey'), modelSelect: $('#set-model-select'), modelCustom: $('#set-model-custom'), rowCustomModel: $('#row-custom-model'),
    name: $('#set-name'), voice: $('#set-voice'), rate: $('#set-rate'), pitch: $('#set-pitch'),
    outRate: $('#out-rate'), outPitch: $('#out-pitch'), speak: $('#set-speak'), wake: $('#set-wake'), wakeMute: $('#set-wake-mute'), listenOpen: $('#set-listen-open'),
    tempo: $('#set-tempo'), followUp: $('#set-followup'), followUpSec: $('#set-followup-sec'),
    testResult: $('#test-result'), notes: $('#notes-view')
  };
  // Formularwerte pro Anbieter zwischenspeichern, damit Umschalten nichts verliert
  let draft = loadSettings(store);
  let shown = draft.provider; // aktuell angezeigter Anbieter

  function stashProvider(id = shown) {
    draft.apiKeys = { ...draft.apiKeys, [id]: f.apikey.value.trim() };
    draft.models = { ...draft.models, [id]: currentModel() };
    if (id === 'custom') draft.customBaseUrl = f.baseurl.value.trim();
  }

  function showProvider(id) {
    const p = PROVIDERS[id];
    shown = id;
    f.provider.value = id;
    f.rowBase.classList.toggle('hidden', id !== 'custom');
    f.baseurl.value = draft.customBaseUrl || '';
    f.apikey.value = draft.apiKeys[id] || '';
    f.testResult.textContent = '';
    renderKeyHint($('#key-hint'), p);
    fillModelSelect(id, draft.models[id] || '');
  }

  /** Bekannte Modelle + „Eigenes Modell…“. selected = gespeicherter Wert. */
  function fillModelSelect(providerId, selected) {
    const p = PROVIDERS[providerId] || PROVIDERS.xai;
    const known = [...(p.models || [])];
    if (p.defaultModel && !known.includes(p.defaultModel)) known.unshift(p.defaultModel);
    // Vom „Laden“-Aufruf zwischengespeicherte Extra-Modelle
    const extra = draft._loadedModels?.[providerId] || [];
    for (const m of extra) if (m && !known.includes(m)) known.push(m);

    const isCustom = selected && !known.includes(selected);
    f.modelSelect.replaceChildren();
    if (!known.length && !selected) {
      f.modelSelect.append(new Option(p.defaultModel || '(kein Vorschlag)', p.defaultModel || ''));
    }
    for (const m of known) f.modelSelect.append(new Option(m, m));
    f.modelSelect.append(new Option('Eigenes Modell…', '__custom__'));

    if (isCustom) {
      f.modelSelect.value = '__custom__';
      f.rowCustomModel.classList.remove('hidden');
      f.modelCustom.value = selected;
    } else {
      f.modelSelect.value = selected || p.defaultModel || (known[0] || '');
      if (![...f.modelSelect.options].some((o) => o.value === f.modelSelect.value)) {
        f.modelSelect.value = known[0] || '__custom__';
      }
      const custom = f.modelSelect.value === '__custom__';
      f.rowCustomModel.classList.toggle('hidden', !custom);
      if (!custom) f.modelCustom.value = '';
      else f.modelCustom.value = selected || '';
    }
  }

  function currentModel() {
    if (f.modelSelect.value === '__custom__') return f.modelCustom.value.trim();
    return (f.modelSelect.value || '').trim();
  }

  async function refreshVoices() {
    const voices = sortVoices(await tts.listVoices());
    fillVoiceSelect(f.voice, voices, loadPersona(store).voiceId);
    return voices;
  }

  function currentPersonaFromForm() {
    return { name: sanitizeName(f.name.value), voiceId: f.voice.value, rate: +f.rate.value, pitch: +f.pitch.value };
  }

  function fill() {
    draft = loadSettings(store);
    const p = loadPersona(store);
    showProvider(draft.provider);
    f.name.value = p.name;
    f.rate.value = effectiveRate(p.rate); f.outRate.textContent = effectiveRate(p.rate).toFixed(2);
    f.pitch.value = p.pitch; f.outPitch.textContent = (+p.pitch).toFixed(1);
    f.speak.checked = draft.speak;
    f.wake.checked = draft.wakeWord;
    f.wakeMute.checked = draft.wakeMuteBeep;
    f.listenOpen.checked = draft.listenOnOpen;
    f.tempo.value = draft.answerTempo;
    f.followUp.checked = draft.followUp.enabled;
    f.followUpSec.value = String(draft.followUp.windowSec);
    fillLook(draft.appearance);
    f.notes.classList.add('hidden');
    fillMemory(draft);
    fillArchive(draft);
    fillBriefing(draft.briefing);
    fillEvening(draft.evening);
    fillWeekly(draft.weekly);
    fillEvents(draft.eventReminders);
    fillSelfCheck(draft.selfCheck);
    renderExact();
    refreshVoices();
  }

  // ---------- v0.9.6 Aussehen ----------
  const lk = {
    theme: $('#set-theme'), accent: $('#set-accent'), motion: $('#set-motion'), textSize: $('#set-textsize'),
    display: $('#set-display'), liveText: $('#set-livetext'), bgMode: $('#set-bg-mode'), bgColor: $('#set-bg-color'),
    bgColor2: $('#set-bg-color2'), bgAngle: $('#set-bg-angle'), outAngle: $('#out-bg-angle'), bgImage: $('#set-bg-image'),
    rowColors: $('#row-bg-colors'), rowColor2: $('#lbl-bg-color2'), rowAngle: $('#row-bg-angle'), rowImage: $('#row-bg-image'),
    contrast: $('#bg-contrast'), reset: $('#btn-bg-reset'),
    fx: { particles: $('#set-fx-particles'), waves: $('#set-fx-waves'), glow: $('#set-fx-glow') }
  };
  lk.accent.replaceChildren(...Object.entries(ACCENTS).map(([id, a]) => new Option(a.label, id)));

  function readLook() {
    return normalizeAppearance({
      theme: lk.theme.value, accent: lk.accent.value, motion: lk.motion.value, textSize: lk.textSize.value,
      display: lk.display.value, liveText: lk.liveText.checked,
      background: { mode: lk.bgMode.value, color: lk.bgColor.value, color2: lk.bgColor2.value, angle: +lk.bgAngle.value },
      effects: Object.fromEntries(Object.entries(lk.fx).map(([k, el]) => [k, el.checked]))
    });
  }
  function renderLookRows(a) {
    const m = a.background.mode;
    lk.rowColors.classList.toggle('hidden', m !== 'color' && m !== 'gradient');
    lk.rowColor2.classList.toggle('hidden', m !== 'gradient');
    lk.rowAngle.classList.toggle('hidden', m !== 'gradient');
    lk.rowImage.classList.toggle('hidden', m !== 'image');
    lk.outAngle.textContent = `${a.background.angle}°`;
    const c = contrastInfo(a);
    lk.contrast.classList.toggle('warn', Boolean(c && !c.ok));
    if (!c) lk.contrast.textContent = m === 'image' ? 'Noch kein Bild gewählt.' : '';
    else if (c.ok) lk.contrast.textContent = `Lesbarkeit gut (Kontrast ${String(c.ratio).replace('.', ',')} : 1) – Textfarbe wird automatisch angepasst (${c.text === 'dark' ? 'dunkel' : 'hell'}).`;
    else lk.contrast.textContent = `⚠️ Text könnte schwer lesbar sein (Kontrast nur ${String(c.ratio).replace('.', ',')} : 1, empfohlen ab 4,5 : 1). Bitte hellere oder dunklere Farben wählen.`;
  }
  function previewLook() { const a = readLook(); renderLookRows(a); applyAppearance(a); }
  function fillLook(a0) {
    const a = normalizeAppearance(a0);
    lk.theme.value = a.theme; lk.accent.value = a.accent; lk.motion.value = a.motion; lk.textSize.value = a.textSize;
    lk.display.value = a.display; lk.liveText.checked = a.liveText;
    lk.bgMode.value = a.background.mode; lk.bgColor.value = a.background.color; lk.bgColor2.value = a.background.color2;
    lk.bgAngle.value = String(a.background.angle);
    for (const [k, el] of Object.entries(lk.fx)) el.checked = a.effects[k];
    lk.bgImage.value = '';
    renderLookRows(a);
  }
  for (const el of [lk.theme, lk.accent, lk.motion, lk.textSize, lk.display, lk.liveText, lk.bgMode, lk.bgColor, lk.bgColor2, lk.bgAngle, ...Object.values(lk.fx)]) {
    el.addEventListener(el.type === 'range' || el.type === 'color' ? 'input' : 'change', previewLook);
  }
  lk.bgImage.addEventListener('change', async () => {
    const file = lk.bgImage.files?.[0];
    if (!file) return;
    try {
      await storeBgImageFromFile(file);
      lk.bgMode.value = 'image';
      previewLook();
      toast('Bild übernommen (nur auf diesem Gerät gespeichert).');
    } catch (e) { toast(e.message); }
  });
  lk.reset.addEventListener('click', () => {
    const d = DEFAULT_APPEARANCE.background;
    lk.bgMode.value = d.mode; lk.bgColor.value = d.color; lk.bgColor2.value = d.color2; lk.bgAngle.value = String(d.angle);
    lk.bgImage.value = '';
    clearBgImage();
    previewLook();
  });

  // ---------- Morgen-Briefing ----------
  const b = {
    enabled: $('#set-brief-enabled'), gap: $('#set-brief-gap'), latest: $('#set-brief-latest'),
    weather: $('#set-brief-weather'), calendar: $('#set-brief-calendar'), news: $('#set-brief-news'),
    battery: $('#set-brief-battery'), notes: $('#set-brief-notes'), impulse: $('#set-brief-impulse'), ressorts: $('#brief-ressorts'),
    bg: $('#set-brief-bg'), speak: $('#set-brief-speak'), titles: $('#set-brief-titles'),
    loc: $('#brief-loc-status'), nativeStatus: $('#brief-native-status')
  };
  const nb = device?.briefing || null;
  b.gap.replaceChildren(...GAP_OPTIONS.map((h) => new Option(`${h} Stunden Pause`, String(h))));
  b.latest.replaceChildren(...LATEST_OPTIONS.map((h) => new Option(`${h}:00 Uhr`, String(h))));
  b.ressorts.replaceChildren(...RESSORT_IDS.map((id) => {
    const l = document.createElement('label');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.value = id; c.className = 'brief-ressort';
    l.append(c, document.createTextNode(' ' + RESSORTS[id].label));
    return l;
  }));

  function fillBriefing(cfg) {
    b.enabled.checked = cfg.enabled;
    b.gap.value = String(cfg.gapHours);
    b.latest.value = String(cfg.latestHour);
    b.weather.checked = cfg.content.weather;
    b.calendar.checked = cfg.content.calendar;
    b.news.checked = cfg.content.news;
    b.battery.checked = cfg.content.battery;
    b.notes.checked = cfg.content.notes;
    b.impulse.checked = cfg.content.impulse;
    b.ressorts.querySelectorAll('input').forEach((c) => { c.checked = cfg.newsRessorts.includes(c.value); });
    b.bg.checked = cfg.background;
    b.speak.checked = cfg.speakAloud;
    b.titles.checked = cfg.speakTitles;
    renderLocation();
    renderNativeStatus();
  }

  function readBriefing() {
    return normalizeBriefingConfig({
      enabled: b.enabled.checked,
      gapHours: Number(b.gap.value),
      latestHour: Number(b.latest.value),
      content: { weather: b.weather.checked, calendar: b.calendar.checked, news: b.news.checked, battery: b.battery.checked, notes: b.notes.checked, impulse: b.impulse.checked },
      newsRessorts: [...b.ressorts.querySelectorAll('input:checked')].map((c) => c.value),
      background: b.bg.checked,
      speakAloud: b.speak.checked,
      speakTitles: b.titles.checked
    }, RESSORT_IDS);
  }

  function renderLocation() {
    const c = loadBriefingState(store).coords;
    if (!c?.at) { b.loc.textContent = '📍 Standort fürs Wetter: noch nicht ermittelt.'; return; }
    const min = Math.round((Date.now() - c.at) / 60000);
    const ago = min < 60 ? `vor ${min} Min.` : min < 1440 ? `vor ${Math.round(min / 60)} Std.` : `vor ${Math.round(min / 1440)} Tagen`;
    b.loc.textContent = `📍 Standort fürs Wetter zuletzt ${ago} ermittelt (auf ca. 1 km gerundet, geht nur an Open-Meteo).`;
  }

  async function renderNativeStatus() {
    if (!nb) return;
    const st = await nb.status();
    if (!st) { b.nativeStatus.textContent = ''; return; }
    const yes = (v, a, n) => (v ? a : n);
    b.nativeStatus.textContent = [
      `Hintergrund: ${yes(st.serviceRunning, 'läuft', 'aus')}`,
      `Benachrichtigungen: ${yes(st.notifications, 'erlaubt', 'aus')}`,
      `Kalender: ${st.calendar === 'granted' ? 'erlaubt' : 'nicht erlaubt'}`,
      `Akku-Optimierung: ${yes(st.ignoringBattery, 'aus (gut)', 'aktiv – kann den Dienst beenden')}`
    ].join(' · ');
  }

  $('#btn-brief-location').addEventListener('click', async () => {
    b.loc.textContent = '📍 Frage Standort ab …';
    const r = await resolveCoords({ device, store, interactive: true, now: new Date(), timeZone: undefined });
    if (r.source === 'live') { renderLocation(); toast('Standort ermittelt.'); }
    else { renderLocation(); toast(r.reason === 'denied' ? 'Standort-Erlaubnis verweigert – bitte in den Einstellungen des Browsers/Handys erlauben.' : 'Standort gerade nicht verfügbar.'); }
  });
  $('#btn-brief-test').addEventListener('click', () => {
    stashProvider();
    saveSettings(store, { briefing: readBriefing() });
    onTestBriefing?.();
  });
  // ---------- Abendzusammenfassung ----------
  const eve = {
    enabled: $('#set-eve-enabled'), start: $('#set-eve-start'), chats: $('#set-eve-chats'), notes: $('#set-eve-notes'),
    timers: $('#set-eve-timers'), calendar: $('#set-eve-calendar'), weather: $('#set-eve-weather'), news: $('#set-eve-news')
  };
  const EVE_CONTENT = ['chats', 'notes', 'timers', 'calendar', 'weather', 'news'];
  eve.start.replaceChildren(...EVENING_START_OPTIONS.map((h) => new Option(`${h}:00 Uhr`, String(h))));
  function fillEvening(cfg) {
    eve.enabled.checked = cfg.enabled;
    eve.start.value = String(cfg.startHour);
    for (const k of EVE_CONTENT) eve[k].checked = cfg.content[k];
  }
  function readEvening() {
    return normalizeEveningConfig({
      enabled: eve.enabled.checked,
      startHour: Number(eve.start.value),
      content: Object.fromEntries(EVE_CONTENT.map((k) => [k, eve[k].checked]))
    });
  }
  $('#btn-eve-test').addEventListener('click', () => {
    stashProvider();
    saveSettings(store, { evening: readEvening() });
    onTestEvening?.();
  });
  // ---------- Wochenrückblick (v0.9.3) ----------
  const wk = { enabled: $('#set-week-enabled'), hour: $('#set-week-hour') };
  wk.hour.replaceChildren(...WEEKLY_HOUR_OPTIONS.map((h) => new Option(`${h}:00 Uhr`, String(h))));
  function fillWeekly(cfg) {
    wk.enabled.checked = cfg.enabled;
    wk.hour.value = String(cfg.hour);
  }
  function readWeekly() {
    return normalizeWeeklyConfig({ enabled: wk.enabled.checked, hour: Number(wk.hour.value) });
  }
  $('#btn-week-test').addEventListener('click', () => {
    stashProvider();
    saveSettings(store, { evening: readEvening(), weekly: readWeekly() });
    onTestWeekly?.();
  });

  // ---------- Termin-Hinweise (v0.9.4, nur Android-App) ----------
  const ev = { enabled: $('#set-ev-enabled'), lead: $('#set-ev-lead'), speak: $('#set-ev-speak'), status: $('#ev-status') };
  const nev = device?.events || null;
  ev.lead.replaceChildren(...EVENT_LEAD_OPTIONS.map((m) => new Option(`${m} Minuten vorher`, String(m))));
  function fillEvents(cfg) {
    ev.enabled.checked = cfg.enabled;
    ev.lead.value = String(cfg.leadMin);
    ev.speak.checked = cfg.speak;
    renderEvents();
  }
  function readEvents() {
    return normalizeEventRemindersConfig({ enabled: ev.enabled.checked, leadMin: Number(ev.lead.value), speak: ev.speak.checked });
  }
  async function renderEvents() {
    if (!nev) { ev.status.textContent = ''; return; }
    const st = await nev.status();
    if (!st) { ev.status.textContent = ''; return; }
    const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const parts = [];
    if (!st.enabled) parts.push('Termin-Hinweise: aus');
    else if (st.calendar !== 'granted') parts.push('Termin-Hinweise: warten auf die Kalender-Erlaubnis');
    else parts.push(st.nextAt ? `Nächster Hinweis: ${clock(st.nextAt)} Uhr` : 'Termin-Hinweise: aktiv – in den nächsten 36 Stunden kein Termin');
    if (st.enabled && st.notifications === false) parts.push('Benachrichtigungen: aus');
    if (st.enabled && st.exact === false) parts.push('ohne „Wecker & Erinnerungen“ ungefähr pünktlich');
    ev.status.textContent = parts.join(' · ');
    $('#btn-ev-cal')?.classList.toggle('hidden', st.calendar === 'granted');
  }
  ev.enabled.addEventListener('change', async () => {
    if (!ev.enabled.checked || !nb) return;
    const st = nev ? await nev.status() : null;
    if (st && st.calendar !== 'granted') await nb.requestCalendar();
    if (st && st.notifications === false) await nb.requestNotifications();
    setTimeout(renderEvents, 800);
  });
  $('#btn-ev-cal')?.addEventListener('click', async () => { if (nb) await nb.requestCalendar(); setTimeout(renderEvents, 800); });
  $('#btn-ev-test')?.addEventListener('click', async () => {
    const r = nev ? await nev.test() : null;
    toast(r?.ok ? 'Test-Hinweis gesendet – schauen Sie in die Benachrichtigungen.' : 'Test-Hinweis nicht möglich – sind Benachrichtigungen erlaubt?');
  });

  const scBox = $('#set-selfcheck');
  const scStatus = $('#selfcheck-status');
  function readSelfCheck() {
    return normalizeSelfCheck({ enabled: Boolean(scBox?.checked) });
  }
  function fillSelfCheck(cfg) {
    if (scBox) scBox.checked = cfg?.enabled !== false;
    renderSelfCheck();
  }
  async function renderSelfCheck() {
    if (!scStatus) return;
    const local = store.get('selfcheck', null);
    let native = null;
    try { native = await device?.selfCheck?.status?.(); } catch { native = null; }
    const times = [local?.lastCheckAt, native?.lastCheckAt].filter(Boolean).sort();
    const at = times.length ? times[times.length - 1] : null;
    const nativeErr = native?.lastErrorOpen ? { open: true, text: native.lastErrorText } : null;
    const err = nativeErr || (local?.lastError?.open ? local.lastError : null);
    scStatus.textContent = formatSelfCheckStatus({ lastCheckAt: at, lastError: err });
  }

  const nbBtn = (id, fn) => $(id)?.addEventListener('click', async () => { await fn(); setTimeout(() => { renderNativeStatus(); renderExact(); }, 800); });
  if (nb) {
    nbBtn('#btn-brief-notif', () => nb.requestNotifications());
    nbBtn('#btn-brief-cal', () => nb.requestCalendar());
    nbBtn('#btn-brief-battery', () => nb.requestIgnoreBattery());
    nbBtn('#btn-brief-appsettings', () => nb.openAppSettings());
    // v0.9: dieselben Wege in „Werkzeuge & Berechtigungen“
    nbBtn('#btn-tools-notif', () => nb.requestNotifications());
    nbBtn('#btn-tools-battery', () => nb.requestIgnoreBattery());
    nbBtn('#btn-tools-appsettings', () => nb.openAppSettings());
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#view-settings').classList.contains('hidden')) { renderNativeStatus(); renderExact(); renderEvents(); renderSelfCheck(); } });
  }

  function draftConfig() {
    stashProvider();
    return resolveProvider({ ...draft, provider: shown });
  }

  // --- Ereignisse ---
  f.provider.addEventListener('change', () => {
    stashProvider(shown); // Werte des alten Anbieters sichern
    showProvider(f.provider.value);
  });
  f.rate.addEventListener('input', () => { f.outRate.textContent = (+f.rate.value).toFixed(2); });
  f.pitch.addEventListener('input', () => { f.outPitch.textContent = (+f.pitch.value).toFixed(1); });

  $('#btn-togglekey').addEventListener('click', () => {
    f.apikey.type = f.apikey.type === 'password' ? 'text' : 'password';
  });

  $('#btn-preview').addEventListener('click', () => {
    const p = currentPersonaFromForm();
    tts.speak(previewSentence(p.name), p);
  });

  f.modelSelect.addEventListener('change', () => {
    const custom = f.modelSelect.value === '__custom__';
    f.rowCustomModel.classList.toggle('hidden', !custom);
    if (custom) f.modelCustom.focus();
  });

  $('#btn-loadmodels').addEventListener('click', async () => {
    f.testResult.className = 'hint';
    f.testResult.textContent = 'Lade Modelle …';
    try {
      const models = await listModels(draftConfig());
      draft._loadedModels = { ...(draft._loadedModels || {}), [shown]: models };
      const keep = currentModel();
      fillModelSelect(shown, keep);
      f.testResult.className = 'hint ok';
      f.testResult.textContent = `${models.length} Modelle geladen – bitte in der Liste wählen.`;
    } catch (e) {
      f.testResult.className = 'hint err';
      f.testResult.textContent = e.message;
    }
  });

  $('#btn-test').addEventListener('click', async () => {
    f.testResult.className = 'hint';
    f.testResult.textContent = 'Teste Verbindung …';
    try {
      const reply = await askAI(draftConfig(), 'Antworte mit genau einem kurzen deutschen Satz.', [{ role: 'user', text: 'Sag Hallo.' }]);
      f.testResult.className = 'hint ok';
      f.testResult.textContent = `✅ Verbindung ok: „${reply}“`;
    } catch (e) {
      f.testResult.className = 'hint err';
      f.testResult.textContent = `❌ ${e.message}`;
    }
  });

  $('#btn-shownotes').addEventListener('click', () => {
    const notes = loadNotes(store);
    f.notes.textContent = notes.length
      ? notes.map((n) => `• ${n.text}  (${new Date(n.at).toLocaleDateString('de-DE')})`).join('\n')
      : 'Keine Notizen gespeichert.';
    f.notes.classList.toggle('hidden');
  });
  $('#btn-clearnotes').addEventListener('click', () => {
    if (confirm('Alle Notizen löschen?')) { store.set('notes', []); f.notes.classList.add('hidden'); toast('Notizen gelöscht.'); }
  });
  $('#btn-clearchat').addEventListener('click', () => {
    if (confirm('Gesamten Chatverlauf löschen?')) { onClearChat(); toast('Chatverlauf gelöscht.'); }
  });

  $('#settings-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    stashProvider();
    const settings = saveSettings(store, {
      provider: shown,
      apiKeys: draft.apiKeys,
      models: draft.models,
      customBaseUrl: draft.customBaseUrl,
      speak: f.speak.checked,
      wakeWord: f.wake.checked,
      wakeMuteBeep: f.wakeMute.checked,
      listenOnOpen: f.listenOpen.checked,
      answerTempo: f.tempo.value,
      followUp: { enabled: f.followUp.checked, windowSec: +f.followUpSec.value },
      appearance: readLook(),
      briefing: readBriefing(),
      evening: readEvening(),
      weekly: readWeekly(),
      eventReminders: readEvents(),
      selfCheck: readSelfCheck(),
      memoryToAI: m.ai.checked,
      archiveToAI: arch.ai.checked,
      prefs: { antwortlaenge: m.len.value, anrede: m.anrede.value, humor: m.humor.value }
    });
    if (settings.appearance?.background?.mode !== 'image' && loadBgImage()) clearBgImage(); // ungenutztes Bild nicht behalten
    const persona = savePersona(store, currentPersonaFromForm());
    toast('Gespeichert.');
    onSaved({ settings, persona });
  });

  // ---------- v0.9: Werkzeuge & Berechtigungen – „Wecker & Erinnerungen“ (genaue Alarme) ----------
  const rem = device?.reminders || null;
  const EXACT_TEXT = {
    granted: '✅ Genaue Erinnerungen: erlaubt.',
    denied: '⚠️ Genaue Erinnerungen: nicht freigegeben – Erinnerungen kommen ungefähr pünktlich.',
    unknown: 'Genaue Erinnerungen: Status unbekannt.'
  };
  async function renderExact() {
    const el = $('#exact-status');
    if (!el) return;
    if (!rem?.exactStatus) { el.textContent = ''; return; }
    const r = await rem.exactStatus();
    el.textContent = EXACT_TEXT[r?.exact] || EXACT_TEXT.unknown;
    $('#btn-exact')?.classList.toggle('hidden', r?.exact === 'granted');
  }
  $('#btn-exact')?.addEventListener('click', async () => {
    if (rem?.openExactSettings) await rem.openExactSettings();
    setTimeout(renderExact, 800);
  });

  // ---------- v0.9 Stufe 0: Schnell fragen (Anleitung + Kachel/Verknüpfung) ----------
  const listenStatus = (t) => { $('#listen-status').textContent = t || ''; };
  $('#listen-guide-list').replaceChildren(...LISTEN_GUIDE.map((g) => {
    const li = document.createElement('li');
    li.dataset.guide = g.id;
    const b = document.createElement('strong');
    b.textContent = g.title + ': ';
    li.append(b, document.createTextNode(g.text));
    return li;
  }));
  const ll = device?.listenLaunch || null;
  $('#btn-listen-tile')?.addEventListener('click', async () => {
    const r = ll ? await ll.addTile() : null;
    listenStatus(r?.ok ? 'Bitte im System-Dialog „Kachel hinzufügen“ bestätigen.'
      : 'Bitte von Hand: zweimal von oben wischen → ✏️ → „Jarvis fragen“ in die Kacheln ziehen.');
  });
  $('#btn-listen-pin')?.addEventListener('click', async () => {
    const r = ll ? await ll.pinShortcut() : null;
    listenStatus(r?.ok ? 'Bitte im Dialog „Hinzufügen“ bestätigen.' : (r?.message || 'Lange auf das Jarvis-Symbol tippen und „Jarvis fragen“ herausziehen.'));
  });

  // ---------- Gedächtnis ----------
  const m = {
    ai: $('#set-mem-ai'), add: $('#mem-new'), status: $('#mem-status'), list: $('#mem-list'),
    importText: $('#mem-import'),
    len: $('#set-pref-len'), anrede: $('#set-pref-anrede'), humor: $('#set-pref-humor')
  };
  const memStatus = (t) => { m.status.textContent = t || ''; };
  function fillPrefSelect(sel, key, value) {
    sel.textContent = '';
    for (const v of PREF_OPTIONS[key]) {
      const o = document.createElement('option');
      o.value = v; o.textContent = PREF_LABELS[key][v];
      sel.append(o);
    }
    sel.value = value;
  }
  function memButton(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `btn ${cls || ''}`.trim(); b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }
  /** Liste neu zeichnen – nur textContent, nie HTML. */
  function renderMemory() {
    const items = [...loadMemory(store).items].sort((a, b) =>
      (b.angeheftet - a.angeheftet) || String(b.geaendert).localeCompare(String(a.geaendert)));
    m.list.textContent = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = 'Noch leer.';
      m.list.append(li);
    }
    for (const it of items) {
      const li = document.createElement('li');
      li.className = 'mem-item';
      li.dataset.id = it.id;
      const text = document.createElement('div');
      text.className = 'mem-text';
      const t = document.createElement('span');
      t.textContent = (it.angeheftet ? '📌 ' : '') + it.text;
      const meta = document.createElement('div');
      meta.className = 'mem-meta';
      meta.textContent = `${KATEGORIE_LABELS[it.kategorie] || it.kategorie} · ${new Date(it.erstellt).toLocaleDateString('de-DE')}`;
      text.append(t, meta);
      const edit = memButton('Bearbeiten', 'mem-btn-edit', () => {
        const inp = document.createElement('input');
        inp.type = 'text'; inp.maxLength = 200; inp.value = it.text; inp.className = 'mem-edit';
        const save = memButton('OK', 'primary mem-btn-save', () => {
          const r = updateMemory(store, it.id, { text: inp.value });
          memStatus(r.ok ? 'Geändert.' : r.message);
          renderMemory();
        });
        li.textContent = '';
        li.append(inp, save, memButton('Abbrechen', '', renderMemory));
        inp.focus();
      });
      const pin = memButton(it.angeheftet ? 'Lösen' : 'Anheften', 'mem-btn-pin', () => {
        updateMemory(store, it.id, { angeheftet: !it.angeheftet });
        renderMemory();
      });
      const del = memButton('Löschen', 'danger mem-btn-del', () => {
        removeMemory(store, it.id);
        memStatus(`Gelöscht: ${it.text}`);
        renderMemory();
      });
      li.append(text, edit, pin, del);
      m.list.append(li);
    }
  }
  function fillMemory(st) {
    m.ai.checked = st.memoryToAI;
    fillPrefSelect(m.len, 'antwortlaenge', st.prefs.antwortlaenge);
    fillPrefSelect(m.anrede, 'anrede', st.prefs.anrede);
    fillPrefSelect(m.humor, 'humor', st.prefs.humor);
    memStatus('');
    renderMemory();
  }
  const addFromField = () => {
    const r = addMemory(store, m.add.value, { quelle: 'einstellungen' });
    memStatus(r.message);
    if (r.ok) m.add.value = '';
    renderMemory();
  };
  $('#btn-mem-add').addEventListener('click', addFromField);
  m.add.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addFromField(); } });
  $('#btn-mem-migrate').addEventListener('click', () => {
    const n = loadNotes(store).length;
    if (!n) { memStatus('Es gibt keine Notizen zum Übernehmen.'); return; }
    if (!confirm(`${n} Notiz(en) ins Gedächtnis übernehmen? Übernommene Notizen werden aus den Notizen entfernt.`)) return;
    const r = migrateNotes(store);
    memStatus(`${r.moved} übernommen${r.skipped ? `, ${r.skipped} blieben Notizen (doppelt, zu lang oder sensibel)` : ''}.`);
    renderMemory();
  });
  $('#btn-mem-export').addEventListener('click', async () => {
    const json = exportMemory(store);
    const r = device?.copyText ? await device.copyText(json) : { ok: false };
    if (r?.ok) memStatus('In die Zwischenablage kopiert.');
    else { m.importText.value = json; $('#mem-import-box').open = true; memStatus('Kopieren ging nicht – der Export steht im Feld unten.'); }
  });
  $('#btn-mem-import').addEventListener('click', () => {
    const r = importMemory(store, m.importText.value);
    memStatus(r.message);
    if (r.ok) m.importText.value = '';
    renderMemory();
  });
  $('#btn-mem-clear').addEventListener('click', () => {
    const n = loadMemory(store).items.length;
    if (!n) { memStatus('Das Gedächtnis ist schon leer.'); return; }
    if (!confirm(`Alle ${n} Einträge im Gedächtnis löschen? Notizen bleiben erhalten.`)) return;
    clearMemory(store);
    memStatus('Gedächtnis gelöscht.');
    renderMemory();
  });

  tts.onVoicesChanged(() => { if (!$('#view-settings').classList.contains('hidden')) refreshVoices(); });

  // ---------- Archiv (v0.11), getrennt von Gedächtnis und kurzen Notizen ----------
  const arch = {
    ai: $('#set-arch-ai'), fach: $('#arch-fach'), status: $('#arch-status'), quelle: $('#arch-quelle'),
    frist: $('#arch-frist'), text: $('#arch-new'), msg: $('#arch-status-msg'), list: $('#arch-list'),
    filterFach: $('#arch-filter-fach'), filterStatus: $('#arch-filter-status'), search: $('#arch-search'),
    importText: $('#arch-import')
  };
  const archStatus = (t) => { arch.msg.textContent = t || ''; };
  function fillSelect(sel, entries, current) {
    const keep = sel.value;
    sel.textContent = '';
    for (const [value, label] of entries) {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      sel.append(o);
    }
    const want = current ?? keep;
    if ([...sel.options].some((o) => o.value === want)) sel.value = want;
  }
  const fachEntries = () => FAECHER.map((f) => [f, f === 'notizen' ? 'Notizen (Archiv)' : FACH_LABELS[f]]);
  fillSelect(arch.fach, fachEntries(), 'todos');
  fillSelect(arch.status, STATUS.map((s) => [s, s]), 'offen');
  fillSelect(arch.quelle, QUELLEN.map((q) => [q, QUELLE_LABELS[q]]), 'du');
  fillSelect(arch.filterFach, [['', 'Alle Fächer'], ...fachEntries()], '');
  fillSelect(arch.filterStatus, [['', 'Alle Status'], ...STATUS.map((s) => [s, s])], '');

  function renderArchive() {
    const q = arch.search.value.trim().toLowerCase();
    const items = [...loadArchive(store).items].filter((it) => {
      if (arch.filterFach.value && it.fach !== arch.filterFach.value) return false;
      if (arch.filterStatus.value && it.status !== arch.filterStatus.value) return false;
      if (!q) return true;
      return it.text.toLowerCase().includes(q);
    }).sort((a, b) => String(b.geaendert).localeCompare(String(a.geaendert)));
    arch.list.textContent = '';
    if (!items.length) {
      const li = document.createElement('li');
      li.className = 'hint';
      li.textContent = 'Noch nichts in dieser Ansicht.';
      arch.list.append(li);
      return;
    }
    for (const it of items) {
      const li = document.createElement('li');
      li.className = 'mem-item arch-item';
      li.dataset.id = it.id;
      const text = document.createElement('div');
      text.className = 'mem-text';
      const t = document.createElement('span');
      const preview = it.text.length > 220 ? it.text.slice(0, 219).trim() + '…' : it.text;
      t.textContent = preview;
      const meta = document.createElement('div');
      meta.className = 'mem-meta';
      const fr = it.frist ? ` · Frist ${it.frist.split('-').reverse().join('.')}` : '';
      meta.textContent = `${fachLabel(it.fach)} · ${it.status} · ${QUELLE_LABELS[it.quelle] || it.quelle}${fr}`;
      text.append(t, meta);
      const actions = document.createElement('div');
      actions.className = 'arch-actions';
      const edit = memButton('Bearbeiten', 'arch-btn-edit', () => {
        const inp = document.createElement('textarea');
        inp.className = 'mem-edit arch-edit';
        inp.maxLength = 3000;
        inp.rows = 3;
        inp.value = it.text;
        const save = memButton('OK', 'primary arch-btn-save', () => {
          const r = updateArchive(store, it.id, { text: inp.value });
          archStatus(r.ok ? 'Geändert.' : r.message);
          renderArchive();
        });
        li.textContent = '';
        li.append(inp, save, memButton('Abbrechen', '', renderArchive));
        inp.focus();
      });
      const doneLabel = it.status === 'erledigt' ? 'Wieder öffnen' : 'Erledigt';
      const done = memButton(doneLabel, 'arch-btn-done', () => {
        updateArchive(store, it.id, { status: it.status === 'erledigt' ? 'offen' : 'erledigt' });
        archStatus(it.status === 'erledigt' ? 'Wieder offen.' : 'Als erledigt markiert.');
        renderArchive();
      });
      const drop = memButton(it.status === 'verworfen' ? 'Nicht verwerfen' : 'Verwerfen', 'arch-btn-drop', () => {
        updateArchive(store, it.id, { status: it.status === 'verworfen' ? 'offen' : 'verworfen' });
        renderArchive();
      });
      const del = memButton('Löschen', 'danger arch-btn-del', () => {
        removeArchive(store, it.id);
        archStatus('Aus dem Archiv gelöscht.');
        renderArchive();
      });
      actions.append(edit, done, drop, del);
      li.append(text, actions);
      arch.list.append(li);
    }
  }
  function fillArchive(st) {
    arch.ai.checked = st.archiveToAI !== false;
    archStatus('');
    renderArchive();
  }
  const addArch = () => {
    const r = addArchive(store, arch.text.value, {
      fach: arch.fach.value,
      status: arch.status.value,
      quelle: arch.quelle.value,
      frist: arch.frist.value || null
    });
    archStatus(r.message);
    if (r.ok && !r.duplicate) {
      arch.text.value = '';
      arch.frist.value = '';
    }
    renderArchive();
  };
  $('#btn-arch-add').addEventListener('click', addArch);
  arch.search.addEventListener('input', renderArchive);
  arch.search.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.preventDefault(); });
  arch.filterFach.addEventListener('change', renderArchive);
  arch.filterStatus.addEventListener('change', renderArchive);
  async function saveArchFile(format) {
    const file = buildArchiveFile(store, format);
    if (!file.ok) { archStatus(file.message); return; }
    if (device?.saveTextFile) {
      const r = await device.saveTextFile({ name: file.name, mime: file.mime, text: file.text });
      if (r?.ok) { archStatus(r.message || `Gesichert: ${file.name}`); return; }
      if (r?.cancelled) { archStatus('Speichern abgebrochen.'); return; }
    }
    const copied = device?.copyText ? await device.copyText(file.text) : { ok: false };
    if (copied?.ok) archStatus('Sicherung in die Zwischenablage kopiert. Beim Wiederherstellen fügen Sie sie unten ein.');
    else {
      arch.importText.value = file.text;
      $('#arch-import-box').open = true;
      archStatus('Kopieren ging nicht – die Sicherung steht im Feld unten.');
    }
  }
  $('#btn-arch-export').addEventListener('click', () => saveArchFile('json'));
  $('#btn-arch-export-txt').addEventListener('click', () => saveArchFile('txt'));
  $('#btn-arch-import').addEventListener('click', () => {
    const r = importArchive(store, arch.importText.value);
    archStatus(r.message);
    if (r.ok) arch.importText.value = '';
    renderArchive();
  });

  return { fill, refreshMemory: renderMemory, refreshArchive: renderArchive };
}
