import { aparar } from './audio.js';
import { prepararParaFala } from './texto.js';

const MOTORES = {
  kokoro: () => import('./motores/kokoro.js'),
  piper: () => import('./motores/piper.js'),
  super: () => import('./motores/super.js'),
};
let pronto;
let pedidoAtual = 0;

function juntar(partes) {
  if (partes.length === 1) return partes[0];
  const tudo = new Float32Array(partes.reduce((t, x) => t + x.length, 0));
  let p = 0;
  for (const x of partes) {
    tudo.set(x, p);
    p += x.length;
  }
  return tudo;
}

onmessage = async ({ data }) => {
  if (data.tipo === 'parar') {
    pedidoAtual = 0;
    return;
  }
  const { id, motor, frases, voz, velocidade, threads, base } = data;
  pedidoAtual = id;
  try {
    const avisar = (feito, total) => postMessage({ tipo: 'baixando', id: pedidoAtual, feito, total });
    pronto ??= MOTORES[motor]().then((m) => m.abrir({ base, threads, avisar }));
    const falar = await pronto.catch((e) => {
      pronto = undefined;
      throw e;
    });
    if (pedidoAtual !== id) return;
    postMessage({ tipo: 'pronto', id });
    for (let i = 0; i < frases.length; i++) {
      // Dá vez a um "parar" que tenha chegado
      await new Promise((r) => setTimeout(r));
      if (pedidoAtual !== id) return;
      const { partes, taxa } = await falar(prepararParaFala(frases[i].texto), voz, velocidade);
      const audio = juntar(partes.map((p) => aparar(p, taxa)));
      postMessage({ tipo: 'frase', id, i, audio, taxa }, [audio.buffer]);
    }
    postMessage({ tipo: 'fim', id });
  } catch (e) {
    postMessage({ tipo: 'erro', id, mensagem: String(e?.stack ?? e) });
  }
};
