import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { criarFonemizador } from '../src/fonemas.js';
import { montar, paraSrt, paraWav, TAXA } from '../src/audio.js';

globalThis.require ??= createRequire(import.meta.url);
const pares = JSON.parse(readFileSync(new URL('./sons.json', import.meta.url)));
test('pronúncia igual à do Kokoro em Python', async () => {
  const { default: carregar } = await import('../public/espeak/espeak-pt.js');
  const sons = criarFonemizador(await carregar());
  for (const [texto, esperado] of pares) assert.equal(sons(texto), esperado, texto);
});
test('monta áudio, tempos e legenda', async () => {
  const f = (s) => new Float32Array(TAXA * s).fill(0.2);
  const m = montar([{ audio: f(1), texto: 'Olá, tudo bem?', pausa: 0.5 }, { audio: f(2), texto: 'Este é um texto mais comprido para virar dois blocos.', pausa: 1 }]);
  assert.equal(m.duracao, 3.5);
  assert.equal(m.tempos[1].inicio, 1.5);
  assert.equal((await paraWav(m.audio)).size, 44 + 3.5 * TAXA * 2);
  const srt = await paraSrt(m.tempos).text();
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,000\nOlá, tudo bem\?\n\n2\n00:00:01,500/);
  assert.match(srt, /--> 00:00:03,500\n/);
});
