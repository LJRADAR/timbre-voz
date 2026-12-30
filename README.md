# Timbre

Texto em voz, em português do Brasil, direto no navegador. Sem cadastro e sem servidor: o texto não sai do aparelho.

**Abrir o app:** https://ljradar.github.io/timbre-voz/

## O que faz

- 67 vozes: 6 brasileiras, 10 em alta definição e 51 estrangeiras que falam português com sotaque
- Amostra de cada voz, mistura entre as do Kokoro e controle de velocidade
- Busca, filtros e vozes favoritas
- Modelos de roteiro e pronúncia ensinada por você (Reels: "rils")
- Lê por extenso valores, medidas, horas, datas, telefones e abreviações
- Acompanha a leitura frase por frase; toque numa frase para ouvir a partir dela
- Troca as vozes de um vídeo pronto: ouve as falas, separa quem fala e põe a voz escolhida, sem recomprimir a imagem
- Baixa em MP3, WAV e legenda (.srt) já no tempo da voz
- Guarda as gravações no próprio aparelho
- Pode ser instalado na tela inicial. Depois do primeiro uso, funciona sem internet

Cada grupo de vozes é baixado só quando usado: Kokoro 88 MB, Piper cerca de 63 MB por voz, Supertonic 398 MB.

## Desenvolver

```
npm install
npm run dev
npm test
npm run build
```

O branch `main` tem o código e o `gh-pages` tem o site pronto (conteúdo da pasta `dist`).

## Licença e créditos

GPL-3.0, porque inclui o [eSpeak NG](https://github.com/espeak-ng/espeak-ng) (reduzido ao português, a partir do pacote [@echogarden/espeak-ng-emscripten](https://github.com/echogarden-project/espeak-ng-emscripten)).

- Modelo e vozes: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache-2.0
- Vozes [Piper](https://huggingface.co/rhasspy/piper-voices): Faber, Cadu e Jeff (CC0)
- [Supertonic 3](https://huggingface.co/Supertone/supertonic-3), [OpenRAIL-M](https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE): tem regras de uso que valem para quem usa o app, entre elas não imitar pessoas sem autorização e avisar que o conteúdo foi gerado por máquina. O código segue o exemplo oficial (MIT, Supertone Inc.)
- Reconhecimento de fala: [Whisper](https://github.com/openai/whisper) (MIT); quem fala: [pyannote segmentation 3.0](https://huggingface.co/onnx-community/pyannote-segmentation-3.0) (MIT)
- Montagem do vídeo: [Mediabunny](https://mediabunny.dev) (MPL-2.0)
- Execução no navegador: [Transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0
- MP3: [lamejs](https://www.npmjs.com/package/@breezystack/lamejs), LGPL-3.0
- Fonte: Instrument Sans, OFL-1.1
- A leitura de números foi escrita para uma edição em português do [Voicebox](https://github.com/jamiepine/voicebox) (MIT)
