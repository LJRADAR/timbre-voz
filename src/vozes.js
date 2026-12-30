// Catálogo de vozes. O id diz qual motor usar: "pf_dora" (Kokoro), "piper:…" ou "super:…".
const kokoro = (id, nome, origem) => ({ id, nome, tipo: `${id[1] === 'f' ? 'feminina' : 'masculina'}${origem ? `, ${origem}` : ''}` });
const varias = (prefixo, origem, nomes) => nomes.split(' ').map((n) => kokoro(`${prefixo}_${n}`, n[0].toUpperCase() + n.slice(1), origem));

export const GRUPOS = [
  {
    nome: 'Brasileiras',
    nota: 'Baixa 88 MB uma vez, para todas.',
    vozes: [kokoro('pf_dora', 'Dora'), kokoro('pm_alex', 'Alex'), kokoro('pm_santa', 'Noel')],
  },
  {
    nome: 'Brasileiras leves',
    nota: 'Mais rápidas, com som mais simples. Cada uma baixa cerca de 63 MB.',
    vozes: [
      { id: 'piper:faber', nome: 'Faber', tipo: 'masculina' },
      { id: 'piper:cadu', nome: 'Cadu', tipo: 'masculina' },
      { id: 'piper:jeff', nome: 'Jeff', tipo: 'masculina' },
      { id: 'piper:edresson', nome: 'Edresson', tipo: 'masculina, som de telefone' },
    ],
  },
  {
    nome: 'Alta definição',
    nota: 'Baixa 398 MB uma vez, para todas. Melhor no computador: no celular pode travar. Ao publicar, a licença pede para avisar que a voz foi feita por IA.',
    link: ['Ver licença', 'https://huggingface.co/Supertone/supertonic-3/blob/main/LICENSE'],
    vozes: [
      ...['Bia', 'Lia', 'Nina', 'Clara', 'Iris'].map((nome, i) => ({ id: `super:F${i + 1}`, nome, tipo: 'feminina' })),
      ...['Caio', 'Davi', 'Enzo', 'Hugo', 'Ravi'].map((nome, i) => ({ id: `super:M${i + 1}`, nome, tipo: 'masculina' })),
    ],
  },
  {
    nome: 'Com sotaque estrangeiro',
    nota: 'Falam português com sotaque. Usam o mesmo download das brasileiras.',
    vozes: [
      ...varias('ef', 'espanhola', 'dora'), ...varias('em', 'espanhola', 'alex santa'),
      ...varias('if', 'italiana', 'sara'), ...varias('im', 'italiana', 'nicola'),
      ...varias('ff', 'francesa', 'siwis'),
      ...varias('af', 'americana', 'alloy aoede bella heart jessica kore nicole nova river sarah sky'),
      ...varias('am', 'americana', 'adam echo eric fenrir liam michael onyx puck santa'),
      ...varias('bf', 'britânica', 'alice emma isabella lily'),
      ...varias('bm', 'britânica', 'daniel fable george lewis'),
      ...varias('hf', 'indiana', 'alpha beta'), ...varias('hm', 'indiana', 'omega psi'),
      ...varias('jf', 'japonesa', 'alpha gongitsune nezumi tebukuro'), ...varias('jm', 'japonesa', 'kumo'),
      ...varias('zf', 'chinesa', 'xiaobei xiaoni xiaoxiao xiaoyi'),
      ...varias('zm', 'chinesa', 'yunjian yunxi yunxia yunyang'),
    ],
  },
];
export const VOZES = GRUPOS.flatMap((g) => g.vozes);
export const acharVoz = (id) => VOZES.find((v) => v.id === id);
export const motorDe = (id) => (id.includes(':') ? id.split(':')[0] : 'kokoro');
