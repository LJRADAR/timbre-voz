// Texto -> sons (IPA) no formato que o modelo Kokoro espera.
const PONTUACAO = /(\s*[;:,.!?¡¿—…"“”«»(){}[\]]+\s*)/;
const TROCAS = [
  ['a_ɪ', 'I'], ['aɪ', 'I'], ['aʊ', 'W'], ['dz', 'ʣ'], ['dʒ', 'ʤ'], ['eɪ', 'A'], ['oʊ', 'O'],
  ['əʊ', 'Q'], ['ss', 'S'], ['ts', 'ʦ'], ['tʃ', 'ʧ'], ['ɔɪ', 'Y'],
];

export function criarFonemizador(modulo) {
  const espeak = new modulo.eSpeakNGWorker();
  if (espeak.set_voice('pt-br')) throw new Error('A pronúncia em português não carregou.');

  const sons = (texto) => {
    const { code, ipa } = espeak.synthesize_ipa(texto);
    if (code) throw new Error('Não foi possível ler este trecho.');
    return ipa
      .trim()
      .split(/\s+/)
      .map((palavra) =>
        // "_" separa os sons: só se troca o que é um som único (t_ʃ não é tʃ)
        palavra
          .split('_')
          .map((som) => TROCAS.reduce((s, [de, para]) => s.replaceAll(de, para), som))
          .join(''),
      )
      .join(' ')
      .replaceAll('-', '');
  };

  return (texto) =>
    texto
      .split(PONTUACAO)
      .map((p, i) => (i % 2 ? p.replace(/[«{[]/g, '(').replace(/[»}\]]/g, ')') : p.trim() ? sons(p) : ''))
      .join('')
      .trim();
}
