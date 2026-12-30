export const TAXA = 24000;

/** Tira o silêncio que o modelo deixa nas pontas; a pausa é posta por nós. */
export function aparar(audio, taxa = TAXA) {
  const limite = 0.006;
  const folga = Math.round(taxa * 0.04);
  let a = 0;
  let b = audio.length - 1;
  while (a < b && Math.abs(audio[a]) < limite) a++;
  while (b > a && Math.abs(audio[b]) < limite) b--;
  return audio.slice(Math.max(0, a - folga), Math.min(audio.length, b + folga * 2));
}

/** Junta os trechos com as pausas. Devolve o áudio e o tempo de cada frase. */
export function montar(trechos, velocidade = 1, taxa = TAXA) {
  const blocos = [];
  const tempos = [];
  let n = 0;
  trechos.forEach(({ audio, texto, pausa }, i) => {
    tempos.push({ texto, inicio: n / taxa, fim: (n + audio.length) / taxa });
    blocos.push([n, audio]);
    n += audio.length + (i < trechos.length - 1 ? Math.round((pausa / velocidade) * taxa) : 0);
  });
  const tudo = new Float32Array(n);
  for (const [pos, audio] of blocos) tudo.set(audio, pos);
  let pico = 0;
  for (const v of tudo) pico = Math.max(pico, Math.abs(v));
  if (pico > 0.01) for (let i = 0; i < n; i++) tudo[i] *= 0.89 / pico;
  return { audio: tudo, tempos, duracao: n / taxa };
}

function paraInt16(audio) {
  const s = new Int16Array(audio.length);
  for (let i = 0; i < audio.length; i++) s[i] = Math.max(-1, Math.min(1, audio[i])) * 32767;
  return s;
}

export function paraWav(audio, taxa = TAXA) {
  const som = paraInt16(audio);
  const v = new DataView(new ArrayBuffer(44));
  const txt = (p, t) => [...t].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0)));
  txt(0, 'RIFF');
  v.setUint32(4, 36 + som.byteLength, true);
  txt(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, taxa, true);
  v.setUint32(28, taxa * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  txt(36, 'data');
  v.setUint32(40, som.byteLength, true);
  return new Blob([v, som], { type: 'audio/wav' });
}

export async function wavParaMp3(wav) {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const taxa = new DataView(await wav.slice(0, 44).arrayBuffer()).getUint32(24, true);
  const som = new Int16Array(await wav.slice(44).arrayBuffer());
  const mp3 = new Mp3Encoder(1, taxa, 128);
  const partes = [];
  for (let i = 0; i < som.length; i += 1152) {
    partes.push(mp3.encodeBuffer(som.subarray(i, i + 1152)));
    if (i % (1152 * 400) === 0) await new Promise((r) => setTimeout(r));
  }
  partes.push(mp3.flush());
  return new Blob(partes, { type: 'audio/mpeg' });
}

const relogio = (s) => {
  const ms = Math.round(s * 1000);
  const p = (n, t = 2) => String(n).padStart(t, '0');
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/** Legenda .srt em blocos curtos, bons para vídeo vertical. */
export function paraSrt(tempos, maximo = 38) {
  const blocos = [];
  for (const { texto, inicio, fim } of tempos) {
    const linhas = [];
    for (const palavra of texto.split(/\s+/)) {
      const atual = linhas.at(-1);
      if (atual && `${atual} ${palavra}`.length <= maximo) linhas[linhas.length - 1] += ` ${palavra}`;
      else linhas.push(palavra);
    }
    const total = linhas.reduce((s, l) => s + l.length, 0);
    let t = inicio;
    for (const l of linhas) {
      const ate = t + ((fim - inicio) * l.length) / total;
      blocos.push(`${blocos.length + 1}\n${relogio(t)} --> ${relogio(ate)}\n${l}\n`);
      t = ate;
    }
  }
  return new Blob([blocos.join('\n')], { type: 'application/x-subrip' });
}

/** Altura das barras da onda (0 a 1), a partir do WAV. */
export async function alturas(wav, barras) {
  const som = new Int16Array(await wav.slice(44).arrayBuffer());
  const passo = som.length / barras;
  const h = Array.from({ length: barras }, (_, i) => {
    let soma = 0;
    let n = 0;
    for (let j = Math.floor(i * passo); j < (i + 1) * passo && j < som.length; j += 4, n++) soma += som[j] ** 2;
    return Math.sqrt(soma / Math.max(1, n));
  });
  const pico = Math.max(...h, 1);
  return h.map((x) => x / pico);
}
