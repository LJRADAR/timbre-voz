// Texto -> sons (IPA) no formato que o modelo Kokoro espera.
const PONTUACAO = /(\s*[;:,.!?¡¿—…"“”«»(){}[\]]+\s*)/;
const TROCAS = [
  ['a_ɪ', 'I'], ['aɪ', 'I'], ['aʊ', 'W'], ['dz', 'ʣ'], ['dʒ', 'ʤ'], ['eɪ', 'A'], ['oʊ', 'O'],
  ['əʊ', 'Q'], ['ss', 'S'], ['ts', 'ʦ'], ['tʃ', 'ʧ'], ['ɔɪ', 'Y'],
];

/** IPA do eSpeak, com "_" entre os sons e a pontuação do texto mantida. */
export function criarLeitor(modulo) {
  const espeak = new modulo.eSpeakNGWorker();
  if (espeak.set_voice('pt-br')) throw new Error('A pronúncia em português não carregou.');

  const sons = (texto) => {
    const { code, ipa } = espeak.synthesize_ipa(texto);
    if (code) throw new Error('Não foi possível ler este trecho.');
    return ipa.trim().replace(/\([a-z-]+\)/g, '').split(/\s+/).join(' ').replaceAll('-', '');
  };

  return (texto) =>
    texto
      .split(PONTUACAO)
      .map((p, i) => (i % 2 ? p : p.trim() ? sons(p) : ''))
      .join('')
      .trim();
}

const juntar = (ipa, trocar) =>
  ipa
    .split(PONTUACAO)
    .map((p, i) => (i % 2 ? p : p.split(' ').map((palavra) => palavra.split('_').map(trocar).join('')).join(' ')))
    .join('');

export function criarFonemizador(modulo) {
  const ler = criarLeitor(modulo);
  // "_" separa os sons: só se troca o que é um som único (t_ʃ não é tʃ)
  return (texto) =>
    juntar(ler(texto), (som) => TROCAS.reduce((s, [de, para]) => s.replaceAll(de, para), som))
      .replace(/[«{[]/g, '(')
      .replace(/[»}\]]/g, ')');
}

/** Números que o modelo Piper espera: ^ sons $, com "_" entre todos. */
export function paraIdsPiper(ipa, mapa) {
  const ids = [...mapa['^'], ...mapa._];
  for (const som of juntar(ipa, (s) => s).normalize('NFD')) if (mapa[som]) ids.push(...mapa[som], ...mapa._);
  return [...ids, ...mapa.$];
}
