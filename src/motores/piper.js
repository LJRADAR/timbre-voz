import * as ort from 'onnxruntime-web/webgpu';
import { baixarTudo } from '../baixar.js';
import { criarLeitor, paraIdsPiper } from '../fonemas.js';
import { abrirEspeak } from './espeak.js';

const RAIZ = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR';

export async function abrir({ base, threads, avisar }) {
  ort.env.wasm.numThreads = threads;
  const ler = criarLeitor(await abrirEspeak(base));
  let atual; // só uma voz na memória por vez

  async function abrirVoz(nome) {
    if (atual?.nome === nome) return atual;
    await atual?.sessao.release();
    atual = undefined;
    const q = nome === 'edresson' ? 'low' : 'medium';
    const url = `${RAIZ}/${nome}/${q}/pt_BR-${nome}-${q}.onnx`;
    const [cfg, modelo] = await baixarTudo([`${url}.json`, url], avisar);
    const config = JSON.parse(new TextDecoder().decode(cfg));
    const sessao = await ort.InferenceSession.create(modelo, { executionProviders: ['wasm'] });
    atual = { nome, config, sessao };
    return atual;
  }

  return async (texto, voz, velocidade) => {
    const { config, sessao } = await abrirVoz(voz.a.split(':')[1]);
    const ids = paraIdsPiper(ler(texto), config.phoneme_id_map);
    const { noise_scale = 0.667, length_scale = 1, noise_w = 0.8 } = config.inference ?? {};
    const r = await sessao.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(noise_scale, length_scale / velocidade, noise_w), [3]),
    });
    return { partes: [Float32Array.from(r[sessao.outputNames[0]].data)], taxa: config.audio.sample_rate };
  };
}
