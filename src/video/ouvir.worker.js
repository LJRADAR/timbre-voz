// Reconhece as falas (Whisper) e quem fala (pyannote), no próprio aparelho.
import { AutoModelForAudioFrameClassification, AutoProcessor, env, pipeline } from '@huggingface/transformers';

const MODELOS = { rapido: 'onnx-community/whisper-base_timestamped', preciso: 'onnx-community/whisper-small_timestamped' };
const PESSOAS = 'onnx-community/pyannote-segmentation-3.0';

onmessage = async ({ data: { som, qualidade, threads } }) => {
  try {
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = threads;
    const arquivos = {};
    const progress_callback = (p) => {
      if (p.status !== 'progress' || !p.total || !p.file.endsWith('.onnx')) return;
      arquivos[p.name + p.file] = [p.loaded, p.total];
      const soma = (i) => Object.values(arquivos).reduce((s, x) => s + x[i], 0);
      postMessage({ tipo: 'baixando', feito: soma(0), total: soma(1) });
    };
    const opcoes = { dtype: 'q8', device: 'wasm', progress_callback };

    const ouvir = await pipeline('automatic-speech-recognition', MODELOS[qualidade], opcoes);
    postMessage({ tipo: 'ouvindo' });
    const longo = som.length > 16000 * 29;
    const { chunks } = await ouvir(som, {
      language: 'portuguese',
      task: 'transcribe',
      return_timestamps: 'word',
      ...(longo ? { chunk_length_s: 30, stride_length_s: 5 } : {}),
    });
    await ouvir.dispose();
    const palavras = (chunks ?? []).map((c) => ({ texto: c.text, inicio: c.timestamp[0], fim: c.timestamp[1] }));

    let turnos = [];
    try {
      postMessage({ tipo: 'separando' });
      const [processador, modelo] = await Promise.all([
        AutoProcessor.from_pretrained(PESSOAS),
        AutoModelForAudioFrameClassification.from_pretrained(PESSOAS, { ...opcoes, dtype: 'fp32' }),
      ]);
      const { logits } = await modelo(await processador(som));
      turnos = processador
        .post_process_speaker_diarization(logits, som.length)[0]
        .filter((t) => t.id >= 1 && t.id <= 3)
        .map((t) => ({ pessoa: t.id, inicio: t.start, fim: t.end }));
    } catch (e) {
      console.warn('Não foi possível separar as pessoas.', e);
    }
    postMessage({ tipo: 'fim', palavras, turnos });
  } catch (e) {
    postMessage({ tipo: 'erro', mensagem: String(e?.stack ?? e) });
  }
};
