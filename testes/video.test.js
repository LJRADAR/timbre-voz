import test from 'node:test';
import assert from 'node:assert/strict';
import { espaco, montarFalas, posicionar, quemFala, tomMedio, velocidadeIdeal } from '../src/video/falas.js';

const p = (texto, inicio, fim) => ({ texto, inicio, fim });
test('separa falas por pausa e por pessoa', () => {
  const palavras = [p(' Oi,', 0.2, 0.5), p(' tudo', 0.5, 0.8), p(' bem?', 0.8, 1.1), p(' Tudo,', 1.3, 1.6), p(' e', 1.6, 1.7), p(' você?', 1.7, 2.1), p(' Ótimo!', 4, 4.5)];
  const turnos = [{ pessoa: 2, inicio: 0.1, fim: 1.15 }, { pessoa: 1, inicio: 1.25, fim: 2.2 }, { pessoa: 2, inicio: 3.9, fim: 4.6 }];
  assert.deepEqual(montarFalas(palavras, turnos, 8).map((f) => [f.pessoa, f.texto]), [[0, 'Oi, tudo bem?'], [1, 'Tudo, e você?'], [0, 'Ótimo!']]);
});
test('ignora ruído e tempos que faltam', () => {
  assert.deepEqual(montarFalas([p('[Música]', 0, 3)], [], 8), []);
  const [f] = montarFalas([p('Olá', 7.9, null)], [], 8);
  assert.equal(f.pessoa, 0);
  assert.ok(f.fim > f.inicio);
  assert.equal(quemFala([], 0, 1), null);
});
test('reconhece tom grave e agudo', () => {
  const som = (hz) => Float32Array.from({ length: 16000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * hz * i) / 16000) + 0.15 * Math.sin((4 * Math.PI * hz * i) / 16000));
  for (const hz of [105, 210]) assert.ok(Math.abs(tomMedio(som(hz), 16000, [{ inicio: 0, fim: 1 }]) - hz) < 4);
  assert.equal(tomMedio(new Float32Array(16000), 16000, [{ inicio: 0, fim: 1 }]), null);
});
test('encaixa a voz nova no tempo', () => {
  assert.equal(velocidadeIdeal(2, 2, 3), 1);
  assert.equal(velocidadeIdeal(1, 3, 4), 0.88);
  assert.equal(velocidadeIdeal(4, 2, 2.5), 1.6);
  const f = [{ texto: 'a', inicio: 0 }, { texto: 'b', inicio: 2 }];
  assert.equal(espaco(f, 0, 5), 1.95);
  assert.deepEqual(posicionar(f, [3, 1], 5).map((x) => [x.inicio, x.longa]), [[0, false], [3.05, true]]);
  assert.equal(posicionar(f, [1, 4], 5)[1].longa, true);
});
