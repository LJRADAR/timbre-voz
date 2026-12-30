import { AutoTokenizer, StyleTextToSpeech2Model, Tensor, env } from '@huggingface/transformers';
import { aparar } from './audio.js';
import { criarFonemizador } from './fonemas.js';
import { prepararParaFala } from './texto.js';

const MODELO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const MAX_SONS = 480;
let pronto;
let pedidoAtual = 0;
let base;
const estilos = {};

function carregar(threads) {
  pronto ??= (async () => {
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = threads;
    const progresso = (p) => {
      if (p.status === 'progress' && p.file.endsWith('.onnx') && p.total)
        postMessage({ tipo: 'baixando', feito: p.loaded, total: p.total });
    };
    const [modulo, tokenizer, modelo] = await Promise.all([
      import(/* @vite-ignore */ new URL('espeak/espeak-pt.js', base).href).then((m) =>
        m.default({ locateFile: (f) => new URL(`espeak/${f}`, base).href }),
      ),
      AutoTokenizer.from_pretrained(MODELO),
      StyleTextToSpeech2Model.from_pretrained(MODELO, { dtype: 'q8', device: 'wasm', progress_callback: progresso }),
    ]);
    return { sons: criarFonemizador(modulo), tokenizer, modelo };
  })().catch((e) => {
    pronto = undefined;
    throw e;
  });
  return pronto;
}

async function estilo(voz) {
  estilos[voz] ??= fetch(new URL(`voz/${voz}.bin`, base)).then(async (r) => {
    if (!r.ok) throw new Error('A voz não carregou.');
    return new Float32Array(await r.arrayBuffer());
  }).catch((e) => {
    delete estilos[voz];
    throw e;
  });
  return estilos[voz];
}

function dividirSons(sons) {
  const partes = [];
  while (sons.length > MAX_SONS) {
    const corte = sons.lastIndexOf(' ', MAX_SONS);
    partes.push(sons.slice(0, corte > 0 ? corte : MAX_SONS));
    sons = sons.slice(corte > 0 ? corte + 1 : MAX_SONS);
  }
  return [...partes, sons];
}

async function falar({ sons, tokenizer, modelo }, texto, voz, velocidade) {
  const [a, b] = await Promise.all([estilo(voz.a), voz.b ? estilo(voz.b) : null]);
  const audios = [];
  for (const parte of dividirSons(sons(prepararParaFala(texto)))) {
    const { input_ids } = tokenizer(parte, { truncation: true });
    const n = Math.min(Math.max(input_ids.dims.at(-1) - 2, 0), 509) * 256;
    const s = a.slice(n, n + 256);
    if (b) for (let i = 0; i < 256; i++) s[i] = s[i] * (1 - voz.mistura) + b[n + i] * voz.mistura;
    const { waveform } = await modelo({
      input_ids,
      style: new Tensor('float32', s, [1, 256]),
      speed: new Tensor('float32', [velocidade], [1]),
    });
    audios.push(aparar(waveform.data));
  }
  if (audios.length === 1) return audios[0];
  const tudo = new Float32Array(audios.reduce((t, x) => t + x.length, 0));
  let p = 0;
  for (const x of audios) {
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
  const { id, frases, voz, velocidade, threads } = data;
  base = data.base;
  pedidoAtual = id;
  try {
    const motor = await carregar(threads);
    postMessage({ tipo: 'pronto', id });
    for (let i = 0; i < frases.length; i++) {
      // Dá vez a um "parar" que tenha chegado
      await new Promise((r) => setTimeout(r));
      if (pedidoAtual !== id) return;
      const audio = await falar(motor, frases[i].texto, voz, velocidade);
      postMessage({ tipo: 'frase', id, i, audio }, [audio.buffer]);
    }
    postMessage({ tipo: 'fim', id });
  } catch (e) {
    postMessage({ tipo: 'erro', id, mensagem: String(e?.message ?? e) });
  }
};
