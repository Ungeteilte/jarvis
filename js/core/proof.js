// v0.13 – „Kein Erledigt ohne Beweis“.
// Eine zentrale Stelle für Werkzeug-Ergebnis und Antwort. Einzelne Werkzeuge formulieren das nicht selbst.
// „Erledigt“ nur, wenn das Ergebnis einen Nachweis trägt (Datei, Timer, Wecker, Erinnerung, Archiv, Entwurf).
// Sonst: „hat nicht geklappt“ oder „ich bin nicht sicher“.

export const FAILED_REPLY = 'Das hat nicht geklappt.';
export const UNSURE_REPLY = 'Ich bin nicht sicher, ob das geklappt hat.';

/** „als erledigt“ ist der Archiv-Status, keine Erfolgsmeldung. */
export function claimsDone(text) {
  return /\berledigt\b/i.test(String(text || '').replace(/\bals\s+erledigt\b/gi, ''));
}

function located(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (obj.id != null && String(obj.id) !== '') return true;
  if (obj.name != null && String(obj.name).trim() !== '') return true;
  if (obj.at != null && String(obj.at) !== '') return true;
  if (obj.path != null && String(obj.path).trim() !== '') return true;
  return false;
}

/** Nachweis am Ergebnis, oder null. Offene Karten, Abbruch und der Uhr-App-Ersatzweg zählen nicht. */
export function proofOf(result) {
  if (!result || typeof result !== 'object') return null;
  if (result.ok === false || result.blocked || result.unsupported) return null;
  if (result.needsConfirm || result.needsTime || result.needsText || result.cancelled || result.pending || result.opened) return null;
  const ev = result.evidence;
  if (ev && typeof ev === 'object' && ev.kind && located(ev)) return ev;
  if (result.alarm && typeof result.alarm === 'object' && result.alarm.hour != null) {
    return { kind: 'alarm', name: 'wecker', at: `${result.alarm.hour}:${result.alarm.minute}` };
  }
  if (result.item && result.item.id != null) return { kind: 'record', id: result.item.id, name: result.item.text || '' };
  if (result.draft && typeof result.draft === 'object' && (result.draft.title || result.draft.name || result.draft.begin)) {
    return { kind: 'draft', name: result.draft.title || result.draft.name || 'entwurf' };
  }
  if ((result.saved === true || result.fileSaved === true) && (result.name || result.file)) {
    return { kind: 'file', name: result.name || result.file };
  }
  if (result.timer && typeof result.timer === 'object' && (result.timer.id != null || result.timer.endsAt != null)) {
    return { kind: 'timer', id: result.timer.id, at: result.timer.endsAt };
  }
  return null;
}

/** 'ok' | 'failed' | 'incomplete' – nur 'ok' darf „erledigt“ heißen. */
export function completionState(result) {
  if (!result || typeof result !== 'object') return 'incomplete';
  if (result.ok === false || result.blocked || result.unsupported) return 'failed';
  if (result.needsConfirm || result.needsTime || result.needsText || result.cancelled || result.pending || result.opened) return 'incomplete';
  if (proofOf(result)) return 'ok';
  if (result.ok === true) return 'incomplete';
  return 'incomplete';
}

export function completionStateOf(results) {
  let failed = false;
  for (const entry of results || []) {
    const state = completionState(entry && entry.result !== undefined ? entry.result : entry);
    if (state === 'ok') return 'ok';
    if (state === 'failed') failed = true;
  }
  return failed ? 'failed' : 'incomplete';
}

export function honestReply(text, results) {
  const raw = String(text ?? '').trim();
  if (!claimsDone(raw)) return raw;
  const state = completionStateOf(results);
  if (state === 'ok') return raw;
  const lead = state === 'failed' ? FAILED_REPLY : UNSURE_REPLY;
  const kept = '\u0000als erledigt\u0000';
  const rest = raw
    .replace(/\bals\s+erledigt\b/gi, kept)
    .replace(/\berledigt\b/gi, '')
    .replaceAll(kept, 'als erledigt')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:;\-–]+/, '')
    .replace(/[\s,.:;\-–]+$/, '')
    .replace(/\s+([,.!?])/g, '$1')
    .trim();
  if (!rest) return lead;
  return `${lead} ${rest}`.replace(/\s{2,}/g, ' ').trim();
}

/** Text eines Werkzeug-Ergebnisses. Ohne Nachweis kein „Erledigt.“. */
export function spokenResult(result) {
  if (!result) return 'Keine Antwort vom Werkzeug.';
  const state = completionState(result);
  const fallback = state === 'ok' ? 'Erledigt.' : state === 'failed' ? FAILED_REPLY : UNSURE_REPLY;
  return honestReply(result.message || fallback, [result]);
}

const NOOP_MSG = /^(?:es gibt keine|es läuft derzeit kein|es sind keine|das archiv ist leer|das gedächtnis ist leer|das gedächtnis ist bereits leer|nichts zu tun)/i;

/**
 * Hängt einen Nachweis an ein wirklich ausgeführtes Schreib- oder Lokal-Werkzeug.
 * Lesen, offene Karten, Abbruch und „es gibt nichts“ bleiben ohne Nachweis.
 * Die Entscheidung liegt hier, nicht in jedem Werkzeug.
 */
export function attest(tool, result) {
  if (!result || typeof result !== 'object') return result;
  if (proofOf(result)) return result;
  if (result.ok !== true) return result;
  if (result.needsConfirm || result.needsTime || result.needsText || result.cancelled || result.pending || result.opened || result.blocked || result.unsupported) return result;
  const risk = tool?.risk;
  if (risk !== 'schreiben' && risk !== 'lokal') return result;
  if (NOOP_MSG.test(String(result.message || '').trim())) return result;
  const name = String(tool.userHint || tool.name || 'aktion');
  return { ...result, evidence: { kind: String(tool.name || 'aktion'), name, id: String(tool.name || 'aktion') } };
}
