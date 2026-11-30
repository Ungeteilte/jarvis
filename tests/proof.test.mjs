// v0.13 – „erledigt“ nur mit Nachweis, zentral im Antwortweg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completionState, honestReply, spokenResult } from '../js/core/proof.js';
import { runToolLoop } from '../js/core/tools/loop.js';
import { createToolRegistry } from '../js/core/tools/registry.js';

const ok = { ok: true, evidence: { kind: 'file', name: 'notiz.txt', id: 'f1' } };
const failed = { ok: false, message: 'Speichern ging schief.' };
const incomplete = { ok: true, needsConfirm: true, message: 'Bitte zuerst Ja tippen.' };

test('Nur ein Werkzeug mit Nachweis darf erledigt heißen', () => {
  assert.equal(completionState(ok), 'ok');
  assert.equal(completionState(failed), 'failed');
  assert.equal(completionState(incomplete), 'incomplete');
  assert.equal(completionState({ ok: true }), 'incomplete');
  assert.match(honestReply('Erledigt, die Datei liegt bereit.', [{ result: ok }]), /erledigt/i);
  const bad = honestReply('Erledigt, ich habe die Datei gespeichert.', [{ result: failed }]);
  assert.match(bad, /hat nicht geklappt/);
  assert.doesNotMatch(bad, /erledigt/i);
  const open = honestReply('Erledigt.', [{ result: incomplete }]);
  assert.match(open, /nicht sicher/);
  assert.doesNotMatch(open, /erledigt/i);
  assert.equal(spokenResult(ok), 'Erledigt.');
  assert.equal(spokenResult(failed), 'Speichern ging schief.');
  assert.doesNotMatch(spokenResult({ ok: true, message: 'Erledigt.' }), /erledigt/i);
  const ask = honestReply('Soll ich „Steuer“ im Archiv als erledigt markieren?', [{ result: incomplete }]);
  assert.match(ask, /als erledigt markieren/);
  assert.doesNotMatch(ask, /nicht sicher/);
});

function scripted(messages) {
  const queue = [...messages];
  return async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: queue.shift() }] }) });
}

test('Antwortweg: die drei Fälle', async () => {
  const cfg = { baseUrl: 'https://api.x.ai/v1', apiKey: 'k', model: 'm' };
  const tool = (name, execute) => ({
    name, risk: 'schreiben', description: name, parameters: { type: 'object', properties: {} }, execute
  });
  const cases = [
    {
      name: 'save_file',
      execute: async () => ({ ok: true, saved: true, name: 'a.txt', message: 'Gespeichert.' }),
      expect: /erledigt/i,
      forbid: null
    },
    {
      name: 'save_file',
      execute: async () => ({ ok: false, message: 'Schreibfehler.' }),
      expect: /hat nicht geklappt/,
      forbid: /erledigt/i
    },
    {
      name: 'save_file',
      execute: async () => ({ ok: true, needsConfirm: true, message: 'Noch nicht gespeichert.' }),
      expect: /nicht sicher|Noch nicht gespeichert/,
      forbid: /erledigt/i
    }
  ];
  for (const c of cases) {
    const registry = createToolRegistry([tool(c.name, c.execute)]);
    const out = await runToolLoop({
      cfg, systemPrompt: 's', history: [{ role: 'user', text: 'Speichere das.' }], registry, ctx: {},
      fetchFn: scripted([
        { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: c.name, arguments: '{}' } }] },
        { role: 'assistant', content: 'Erledigt.' }
      ])
    });
    const text = c.execute.toString().includes('needsConfirm') && out.confirm ? out.text : out.text;
    assert.match(text, c.expect, c.execute.toString().slice(0, 80));
    if (c.forbid) assert.doesNotMatch(text, c.forbid);
  }
});
