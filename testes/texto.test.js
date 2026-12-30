import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dividirEmFrases, prepararParaFala } from '../src/texto.js';

const casos = JSON.parse(readFileSync(new URL('./casos.json', import.meta.url)));
test('lê igual à edição para computador', () => {
  for (const [entrada, esperado] of casos) assert.equal(prepararParaFala(entrada), esperado, entrada);
});
test('não corta em abreviações nem em valores', () => {
  assert.deepEqual(
    dividirEmFrases('Fica na Av. Paulista. Custa R$ 850.000. Fale com o Dr. Ivo!\n\nTchau').map((f) => f.texto),
    ['Fica na Av. Paulista.', 'Custa R$ 850.000.', 'Fale com o Dr. Ivo!', 'Tchau'],
  );
});
test('frase longa vira trechos curtos sem perder texto', () => {
  const longa = `${'casa ampla com quintal, '.repeat(30)}fim.`;
  const t = dividirEmFrases(longa);
  assert.ok(t.length > 1 && t.every((f) => f.texto.length <= 201));
  assert.equal(t.map((f) => f.texto).join(' '), longa);
});
test('pronúncia ensinada troca só a palavra inteira', async () => {
  const { aplicarPronuncias } = await import('../src/texto.js');
  const l = [{ de: 'reels', para: 'rils' }, { de: 'C++', para: 'cê mais mais' }];
  assert.equal(aplicarPronuncias('Reels, reelsão e C++.', l), 'rils, reelsão e cê mais mais.');
});
