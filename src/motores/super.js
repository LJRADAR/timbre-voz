// Supertonic 3. Segue o exemplo oficial (MIT) de github.com/supertone-inc/supertonic, pasta web.
import * as ort from 'onnxruntime-web/webgpu';
import { baixarTudo } from '../baixar.js';

const RAIZ = 'https://huggingface.co/Supertone/supertonic-3/resolve/main';
const PASSOS = 8;

export function limparTexto(texto) {
  let t = texto
    .normalize('NFKD')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[–‑—]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’´`]/g, "'")
    .replace(/[_[\]|/#→←]/g, ' ')
    .replace(/[♥☆♡©\\]/g, '')
    .replace(/@/g, ' arroba ')
    .replace(/ ([,.!?;:'])/g, '$1')
    .replace(/"{2,}/g, '"')
    .replace(/'{2,}/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!/[.!?;:,'")\]}…»]$/.test(t)) t += '.';
  return `<pt>${t}</pt>`;
}

export async function abrir({ threads, avisar }) {
  ort.env.wasm.numThreads = threads;
  const arquivos = ['tts.json', 'unicode_indexer.json', 'duration_predictor.onnx', 'text_encoder.onnx', 'vector_estimator.onnx', 'vocoder.onnx'];
  const dados = await baixarTudo(arquivos.map((a) => `${RAIZ}/onnx/${a}`), avisar);
  const json = (b) => JSON.parse(new TextDecoder().decode(b));
  const cfg = json(dados[0]);
  const letras = json(dados[1]);

  async function sessoes(ep) {
    const s = [];
    for (const d of dados.slice(2)) {
      s.push(await ort.InferenceSession.create(d, { executionProviders: [ep], graphOptimizationLevel: 'all' }));
    }
    return s;
  }
  let abertas;
  if (navigator.gpu && (await navigator.gpu.requestAdapter().catch(() => null))) {
    abertas = await sessoes('webgpu').catch((e) => console.warn('Sem placa de vídeo, usando o processador.', e));
  }
  abertas ??= await sessoes('wasm');
  dados.length = 0;
  const [duracao, codificador, estimador, vocoder] = abertas;

  const f32 = (d, dims) => new ort.Tensor('float32', d, dims);
  const estilos = {};
  const estilo = (nome) =>
    (estilos[nome] ??= baixarTudo([`${RAIZ}/voice_styles/${nome}.json`], () => {})
      .then(([b]) => {
        const j = json(b);
        const t = ({ data, dims }) => f32(Float32Array.from(data.flat(Infinity)), [1, dims[1], dims[2]]);
        return { ttl: t(j.style_ttl), dp: t(j.style_dp) };
      })
      .catch((e) => {
        delete estilos[nome];
        throw e;
      }));

  return async (texto, voz, velocidade) => {
    const st = await estilo(voz.a.split(':')[1]);
    const t = limparTexto(texto);
    const n = t.length;
    const ids = BigInt64Array.from({ length: n }, (_, i) => BigInt(letras[t.charCodeAt(i)] ?? -1));
    const text_ids = new ort.Tensor('int64', ids, [1, n]);
    const text_mask = f32(new Float32Array(n).fill(1), [1, 1, n]);

    const d = await duracao.run({ text_ids, style_dp: st.dp, text_mask });
    const segundos = d.duration.data[0] / (1.05 * velocidade);
    const { text_emb } = await codificador.run({ text_ids, style_ttl: st.ttl, text_mask });

    const taxa = cfg.ae.sample_rate;
    const amostras = Math.floor(segundos * taxa);
    const bloco = cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor;
    const len = Math.max(1, Math.ceil(amostras / bloco));
    const dim = cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor;
    let x = Float32Array.from({ length: dim * len }, () =>
      Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * Math.cos(2 * Math.PI * Math.random()),
    );
    const latent_mask = f32(new Float32Array(len).fill(1), [1, 1, len]);
    for (let passo = 0; passo < PASSOS; passo++) {
      const r = await estimador.run({
        noisy_latent: f32(x, [1, dim, len]),
        text_emb,
        style_ttl: st.ttl,
        latent_mask,
        text_mask,
        current_step: f32(Float32Array.of(passo), [1]),
        total_step: f32(Float32Array.of(PASSOS), [1]),
      });
      x = Float32Array.from(r.denoised_latent.data);
    }
    const { wav_tts } = await vocoder.run({ latent: f32(x, [1, dim, len]) });
    return { partes: [Float32Array.from(wav_tts.data).slice(0, amostras)], taxa };
  };
}
