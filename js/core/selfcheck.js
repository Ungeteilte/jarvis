// v0.13 – kurze Prüfung auf dem Gerät. Kein Netz, keine KI.
// Android plant sie als einen WorkManager-Auftrag (Name jarvis-self-check, mindestens 15 Minuten).
// Samsung kann den Auftrag verschieben. Die angezeigte Zeit ist immer die echte letzte Prüfung.

export const SELF_CHECK_WORK = 'jarvis-self-check';
export const SELF_CHECK_INTERVAL_MIN = 15;

export function normalizeSelfCheck(raw) {
  const src = raw && typeof raw.selfCheck === 'object' ? raw.selfCheck : (raw || {});
  const enabled = src.enabled !== false;
  let intervalMin = Number(src.intervalMin);
  if (!Number.isFinite(intervalMin)) intervalMin = SELF_CHECK_INTERVAL_MIN;
  intervalMin = Math.max(SELF_CHECK_INTERVAL_MIN, Math.round(intervalMin));
  return { enabled, intervalMin };
}

/** Ein eindeutiger Name, oder keiner, wenn der Schalter aus ist. Intervall nie unter 15 Minuten. */
export function selfCheckPlan(settings) {
  const cfg = normalizeSelfCheck(settings);
  return {
    enabled: cfg.enabled,
    uniqueName: SELF_CHECK_WORK,
    names: cfg.enabled ? [SELF_CHECK_WORK] : [],
    intervalMin: SELF_CHECK_INTERVAL_MIN
  };
}

/**
 * Reine Entscheidung. scheduledIds === null heißt: die Alarmliste ist unbekannt – dann keine Meldung
 * über fehlende Erinnerungen (kein Fehlalarm). lastError nur, wenn er noch offen und mit Text bekannt ist.
 */
export function evaluateSelfCheck({
  storageOk,
  remindersReadable,
  reminders = [],
  scheduledIds = null,
  lastError = null,
  alreadyNotified = '',
  now = Date.now()
} = {}) {
  const problems = [];
  if (storageOk !== true) {
    problems.push({ code: 'storage', text: 'Der Speicher auf dem Gerät lässt sich nicht lesen und schreiben.' });
  }
  if (remindersReadable === false) {
    problems.push({ code: 'reminders', text: 'Die geplanten Erinnerungen lassen sich nicht mehr lesen.' });
  } else if (Array.isArray(scheduledIds)) {
    const ids = new Set(scheduledIds.map((id) => String(id)));
    const missing = (reminders || []).filter((r) => r && !r.done && Date.parse(r.at) > now && !ids.has(String(r.id)));
    if (missing.length === 1) {
      problems.push({ code: 'reminders-missing', text: 'Eine geplante Erinnerung ist nicht mehr vorhanden.' });
    } else if (missing.length > 1) {
      problems.push({ code: 'reminders-missing', text: `${missing.length} geplante Erinnerungen sind nicht mehr vorhanden.` });
    }
  }
  if (lastError && lastError.open && lastError.code && String(lastError.text || '').trim()) {
    problems.push({ code: 'last-error', text: String(lastError.text).trim() });
  }
  const signature = problems.map((p) => p.code).join('|');
  const notify = problems.length > 0 && signature !== String(alreadyNotified || '');
  return {
    ok: problems.length === 0,
    problems,
    notify,
    signature,
    checkedAt: new Date(now).toISOString(),
    onTime: false
  };
}

export function probeStorage(store) {
  const token = `p${Date.now().toString(36)}`;
  try {
    store.set('selfcheckProbe', { token });
    const back = store.get('selfcheckProbe', null);
    store.remove('selfcheckProbe');
    return Boolean(back && back.token === token);
  } catch {
    return false;
  }
}

/** Kaputtes JSON ist ein Problem. Ein fehlender Schlüssel heißt: keine Erinnerungen, das ist in Ordnung. */
export function snapshotReminders(store) {
  try {
    const raw = typeof store?.raw === 'function' ? store.raw('reminders') : undefined;
    if (typeof store?.raw === 'function') {
      if (raw == null || raw === '') return { readable: true, reminders: [] };
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return { readable: false, reminders: [] };
      for (const r of parsed) {
        if (!r || typeof r !== 'object' || r.id == null || !r.at || !r.text) return { readable: false, reminders: [] };
      }
      return { readable: true, reminders: parsed };
    }
    const list = store.get('reminders', null);
    if (list == null) return { readable: true, reminders: [] };
    if (!Array.isArray(list)) return { readable: false, reminders: [] };
    return { readable: true, reminders: list };
  } catch {
    return { readable: false, reminders: [] };
  }
}

export function performSelfCheck(store, { now = Date.now(), scheduledIds = null, lastError = null } = {}) {
  const storageOk = probeStorage(store);
  const snap = snapshotReminders(store);
  const prev = store.get('selfcheck', {}) || {};
  const result = evaluateSelfCheck({
    storageOk,
    remindersReadable: snap.readable,
    reminders: snap.reminders,
    scheduledIds,
    lastError,
    alreadyNotified: prev.notified || '',
    now
  });
  const state = {
    lastCheckAt: result.checkedAt,
    lastError: result.ok ? null : {
      code: result.problems[0]?.code || 'problem',
      text: result.problems.map((p) => p.text).join(' '),
      open: true
    },
    notified: result.ok ? '' : (result.notify ? result.signature : (prev.notified || result.signature)),
    ok: result.ok
  };
  store.set('selfcheck', state);
  return { ...result, state };
}

export function formatSelfCheckStatus(state) {
  const parts = [];
  const at = state?.lastCheckAt ? new Date(state.lastCheckAt) : null;
  if (!at || Number.isNaN(at.getTime())) {
    parts.push('Noch nicht geprüft.');
  } else {
    const shown = at.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    parts.push(`Zuletzt geprüft: ${shown} Uhr.`);
  }
  parts.push('Das ist die echte Uhrzeit. Android und Samsung können die Prüfung verschieben. Ich behaupte nicht, pünktlich geprüft zu haben.');
  if (state?.lastError?.open && state.lastError.text) parts.push(String(state.lastError.text));
  return parts.join(' ');
}

/** Lokale Antwort. null, wenn der Satz nicht danach fragt. */
export function selfCheckReply(input, state) {
  const t = String(input || '').trim().toLowerCase().replace(/[.!?]+$/g, '').replace(/\s+/g, ' ');
  if (t !== 'hast du geprüft' && t !== 'hast du dich geprüft' && t !== 'selbstprüfung' && t !== 'selbstpruefung') return null;
  return { text: formatSelfCheckStatus(state) };
}
