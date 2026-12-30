import { AutoTokenizer, StyleTextToSpeech2Model, Tensor, env } from '@huggingface/transformers';
import { criarFonemizador } from '../fonemas.js';
import { abrirEspeak } from './espeak.js';

const MODELO = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const MAX_SONS = 480;

function dividirSons(sons) {
  const partes = [];
  while (sons.length > MAX_SONS) {
    const corte = sons.lastIndexOf(' ', MAX_SONS);
    partes.push(sons.slice(0, corte > 0 ? corte : MAX_SONS));
    sons = sons.slice(corte > 0 ? corte + 1 : MAX_SONS);
  }
  return [...partes, sons];
}

export async function abrir({ base, threads, avisar }) {
  env.allowLocalModels = false;
  env.backends.onnx.wasm.numThreads = threads;
  const [espeak, tokenizer, modelo] = await Promise.all([
    abrirEspeak(base),
    AutoTokenizer.from_pretrained(MODELO),
    StyleTextToSpeech2Model.from_pretrained(MODELO, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (p) => p.status === 'progress' && p.file.endsWith('.onnx') && p.total && avisar(p.loaded, p.total),
    }),
  ]);
  const sons = criarFonemizador(espeak);
  const estilos = {};
  const estilo = (voz) =>
    (estilos[voz] ??= (async () => {
      const r = await fetch(
        voz[0] === 'p' ? new URL(`voz/${voz}.bin`, base) : `https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/voices/${voz}.bin`,
      );
      if (!r.ok) throw new Error('A voz não carregou.');
      return new Float32Array(await r.arrayBuffer());
    })().catch((e) => {
      delete estilos[voz];
      throw e;
    }));

  return async (texto, voz, velocidade) => {
    const [a, b] = await Promise.all([estilo(voz.a), voz.b ? estilo(voz.b) : null]);
    const partes = [];
    for (const parte of dividirSons(sons(texto))) {
      const { input_ids } = tokenizer(parte, { truncation: true });
      const n = Math.min(Math.max(input_ids.dims.at(-1) - 2, 0), 509) * 256;
      const s = a.slice(n, n + 256);
      if (b) for (let i = 0; i < 256; i++) s[i] = s[i] * (1 - voz.mistura) + b[n + i] * voz.mistura;
      const { waveform } = await modelo({
        input_ids,
        style: new Tensor('float32', s, [1, 256]),
        speed: new Tensor('float32', [velocidade], [1]),
      });
      partes.push(waveform.data);
    }
    return { partes, taxa: 24000 };
  };
}
