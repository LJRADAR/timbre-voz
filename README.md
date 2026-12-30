# Timbre

Texto em voz, em português do Brasil, direto no navegador. Sem cadastro e sem servidor: o texto não sai do aparelho.

**Abrir o app:** https://ljradar.github.io/timbre-voz/

## O que faz

- Três vozes brasileiras, com mistura entre elas e controle de velocidade
- Lê por extenso valores, medidas, horas, datas, telefones e abreviações
- Acompanha a leitura frase por frase; toque numa frase para ouvir a partir dela
- Baixa em MP3, WAV e legenda (.srt) já no tempo da voz
- Guarda as gravações no próprio aparelho
- Pode ser instalado na tela inicial. Depois do primeiro uso, funciona sem internet

Na primeira geração, o navegador baixa o modelo de voz (cerca de 90 MB).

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
- Execução no navegador: [Transformers.js](https://github.com/huggingface/transformers.js), Apache-2.0
- MP3: [lamejs](https://www.npmjs.com/package/@breezystack/lamejs), LGPL-3.0
- Fonte: Instrument Sans, OFL-1.1
- A leitura de números foi escrita para uma edição em português do [Voicebox](https://github.com/jamiepine/voicebox) (MIT)
