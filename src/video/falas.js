// Contas do vídeo: juntar palavras em falas, achar quem fala e encaixar a voz nova no tempo.

const RUIDO = /^[\s[(♪*]*(música|musica|aplausos|risos|silêncio|som|music|applause)[\s\])♪*.]*$|amara\.org|legendas? pela comunidade|^[\s♪.…-]*$/i;
const PAUSA = 0.6;
const MAX_FALA = 9;

/** Pessoa que mais fala entre a e b. turnos: [{ pessoa, inicio, fim }] */
export function quemFala(turnos, a, b) {
  const soma = new Map();
  let perto = null;
  let distancia = Infinity;
  for (const t of turnos) {
    const junto = Math.min(b, t.fim) - Math.max(a, t.inicio);
    if (junto > 0) soma.set(t.pessoa, (soma.get(t.pessoa) ?? 0) + junto);
    else if (-junto < distancia) [distancia, perto] = [-junto, t.pessoa];
  }
  return soma.size ? [...soma].sort((x, y) => y[1] - x[1])[0][0] : perto;
}

/** palavras: [{ texto, inicio, fim }] -> falas: [{ pessoa, texto, inicio, fim }], pessoas numeradas pela ordem em que aparecem. */
export function montarFalas(palavras, turnos, duracao) {
  const falas = [];
  for (const p of palavras) {
    const texto = p.texto.trim();
    if (!texto) continue;
    const inicio = Math.max(0, Math.min(p.inicio ?? 0, duracao));
    const fim = Math.max(inicio + 0.05, Math.min(p.fim ?? inicio + 0.3, duracao));
    const pessoa = quemFala(turnos, inicio, fim);
    const f = falas.at(-1);
    const nova =
      !f ||
      inicio - f.fim > PAUSA ||
      fim - f.inicio > MAX_FALA ||
      (pessoa !== f.pessoa && /[.!?…,;:]$/.test(f.texto)) ||
      (pessoa !== f.pessoa && inicio - f.fim > 0.15) ||
      (/[.!?…]$/.test(f.texto) && f.fim - f.inicio > 1.2);
    if (nova) falas.push({ pessoa, texto, inicio, fim });
    else {
      f.texto += ` ${texto}`;
      f.fim = fim;
    }
  }
  const limpas = falas.filter((f) => !RUIDO.test(f.texto));
  // Reavalia pela fala inteira: mais confiável do que palavra a palavra
  const ordem = new Map();
  for (const f of limpas) {
    const p = quemFala(turnos, f.inicio, f.fim) ?? 0;
    if (!ordem.has(p)) ordem.set(p, ordem.size);
    f.pessoa = ordem.get(p);
  }
  return limpas;
}

/** Tom médio da voz em Hz (mediana), por autocorrelação. */
export function tomMedio(som, taxa, trechos) {
  const n = Math.round(taxa * 0.04);
  const min = Math.floor(taxa / 330);
  const max = Math.ceil(taxa / 75);
  const tons = [];
  for (const { inicio, fim } of trechos) {
    for (let p = Math.floor(inicio * taxa); p + n + max < Math.min(fim * taxa, som.length); p += n * 2) {
      let e0 = 0;
      for (let i = 0; i < n; i++) e0 += som[p + i] ** 2;
      if (e0 / n < 1e-4) continue;
      const r = [];
      for (let k = min; k <= max; k++) {
        let s = 0;
        let e = 0;
        for (let i = 0; i < n; i++) {
          s += som[p + i] * som[p + i + k];
          e += som[p + i + k] ** 2;
        }
        r.push(s / Math.sqrt(e0 * e || 1));
      }
      const melhor = Math.max(...r);
      if (melhor < 0.6) continue;
      // O primeiro pico quase tão alto evita cair uma oitava
      const k = r.findIndex((v, i) => v > melhor * 0.9 && v >= (r[i - 1] ?? -1) && v >= (r[i + 1] ?? -1));
      tons.push(taxa / (min + k));
    }
  }
  tons.sort((a, b) => a - b);
  return tons.length ? tons[tons.length >> 1] : null;
}

const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

/** Tempo que a fala i tem até a próxima (ou até o fim do vídeo). */
export const espaco = (falas, i, duracao) => Math.max(0.3, (falas[i + 1]?.inicio ?? duracao) - falas[i].inicio - 0.05);

/** Velocidade para a voz nova durar como a original, sem atropelar a próxima. */
export function velocidadeIdeal(naturalSeg, originalSeg, livreSeg) {
  const v = limitar(naturalSeg / originalSeg, 0.88, 1.3);
  return limitar(Math.max(v, naturalSeg / livreSeg), 0.88, 1.6);
}

/** Posição final de cada fala. Se uma passar do tempo, empurra a próxima e marca o atraso. */
export function posicionar(falas, duracoes, duracao) {
  let livre = 0;
  return falas.map((f, i) => {
    const inicio = Math.max(f.inicio, livre);
    const fim = inicio + duracoes[i];
    livre = fim + 0.05;
    return { texto: f.texto, inicio, fim: Math.min(fim, duracao), longa: inicio - f.inicio > 0.35 || fim > duracao + 0.05 };
  });
}
