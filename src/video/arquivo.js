// Tira o som do vídeo e devolve o mesmo vídeo com outro som. A imagem não é recomprimida.
const TAXA = 48000;

export async function abrirSom(arquivo) {
  const ctx = new OfflineAudioContext(2, 1, TAXA);
  return ctx.decodeAudioData(await arquivo.arrayBuffer());
}
/** Som mono em 16 kHz, como o reconhecimento de fala pede. */
export async function paraOuvir(som) {
  const ctx = new OfflineAudioContext(1, Math.ceil(som.duration * 16000), 16000);
  const s = ctx.createBufferSource();
  s.buffer = som;
  s.connect(ctx.destination);
  s.start();
  return (await ctx.startRendering()).getChannelData(0);
}
/** vozes: [{ audio, taxa, inicio }]; falas: trechos em que a voz original some. */
export async function misturar(som, vozes, falas, duracao, manterFundo) {
  const ctx = new OfflineAudioContext(2, Math.ceil(duracao * TAXA), TAXA);
  if (manterFundo) {
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    s.buffer = som;
    s.connect(g).connect(ctx.destination);
    const pontos = [];
    for (const f of falas) {
      const a = Math.max(0, f.inicio - 0.12);
      const b = f.fim + 0.15;
      if (pontos.length && a < pontos.at(-1)[1] + 0.35) pontos.at(-1)[1] = Math.max(b, pontos.at(-1)[1]);
      else pontos.push([a, b]);
    }
    g.gain.setValueAtTime(1, 0);
    for (const [a, b] of pontos) {
      g.gain.setValueAtTime(1, Math.max(0, a - 0.06));
      g.gain.linearRampToValueAtTime(0, a);
      g.gain.setValueAtTime(0, b);
      g.gain.linearRampToValueAtTime(1, b + 0.1);
    }
    s.start();
  }
  for (const { audio, taxa, inicio } of vozes) {
    const b = ctx.createBuffer(1, audio.length, taxa);
    b.copyToChannel(audio, 0);
    let pico = 0;
    for (const v of audio) pico = Math.max(pico, Math.abs(v));
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    g.gain.value = pico > 0.01 ? Math.min(6, 0.82 / pico) : 1;
    s.buffer = b;
    s.connect(g).connect(ctx.destination);
    s.start(inicio);
  }
  return ctx.startRendering();
}

export async function trocarSom(arquivo, som) {
  const mb = await import('mediabunny');
  if (!(await mb.canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: TAXA }))) {
    (await import('@mediabunny/aac-encoder')).registerAacEncoder();
  }
  const entrada = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(arquivo) });
  const trilha = await entrada.getPrimaryVideoTrack();
  if (!trilha) throw new Error('sem-imagem');
  const formato = new mb.Mp4OutputFormat({ fastStart: 'in-memory' });
  if (!formato.getSupportedVideoCodecs().includes(trilha.codec)) throw new Error('formato');
  const saida = new mb.Output({ format: formato, target: new mb.BufferTarget() });
  const imagem = new mb.EncodedVideoPacketSource(trilha.codec);
  const audio = new mb.AudioBufferSource({ codec: 'aac', bitrate: 192000 });
  saida.addVideoTrack(imagem, { rotation: trilha.rotation });
  saida.addAudioTrack(audio);
  await saida.start();
  const decoderConfig = await trilha.getDecoderConfig();
  const somando = audio.add(som).then(() => audio.close());
  for await (const pacote of new mb.EncodedPacketSink(trilha).packets()) await imagem.add(pacote, { decoderConfig });
  imagem.close();
  await somando;
  await saida.finalize();
  return new Blob([saida.target.buffer], { type: 'video/mp4' });
}
