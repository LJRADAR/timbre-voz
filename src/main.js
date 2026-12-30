import '@fontsource-variable/instrument-sans';
import './estilo.css';
import { alturas, montar, paraSrt, paraWav, wavParaMp3 } from './audio.js';
import { apagar, guardar, listar } from './guardar.js';
import { aplicarPronuncias, dividirEmFrases, prepararParaFala } from './texto.js';
import { acharVoz, GRUPOS, motorDe, VOZES } from './vozes.js';

const $ = (id) => document.getElementById(id);
const criar = (tag, props = {}, ...filhos) => {
  const { dados, ...resto } = props;
  const e = Object.assign(document.createElement(tag), resto);
  Object.assign(e.dataset, dados);
  e.append(...filhos);
  return e;
};
const icone = (nome, classe = '') => {
  const t = document.createElement('template');
  t.innerHTML = `<svg class="${classe}" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
  return t.content.firstChild;
};
const nomeVoz = (id) => acharVoz(id)?.nome ?? '';
const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const mb = (n) => Math.round(n / 1048576);

// ── Rascunho e ajustes ───────────────────────────────────────────────
const ler = (chave, padrao) => {
  try {
    return JSON.parse(localStorage.getItem(`timbre:${chave}`)) ?? padrao;
  } catch {
    return padrao;
  }
};
const gravar = (chave, valor) => {
  try {
    localStorage.setItem(`timbre:${chave}`, JSON.stringify(valor));
  } catch {}
};
const MODELOS = {
  'Anúncio de imóvel': 'Apartamento de 120 m² na Av. Paulista, com 3 dorms e 2 vagas, por R$ 850.000. Visitas das 9h às 17h30. Vem conhecer!',
  'Abertura de Reels': 'Para tudo e olha isso! Em menos de 1 minuto, eu vou te mostrar um jeito simples de fazer. Fica até o final, porque a última dica é a melhor.',
  'Convite para evento': 'Você é nosso convidado! Dia 15/03, às 19h30, a gente se encontra para uma noite especial. A entrada é gratuita. Confirme sua presença!',
  Narração: 'Era cedo quando a cidade começou a acordar. As luzes se apagavam, uma a uma, e o primeiro café já perfumava a rua.',
};
const ajustes = { voz: 'pf_dora', misturar: '', mistura: 50, velocidade: 1, pausas: 1, ...ler('ajustes', {}) };
if (!acharVoz(ajustes.voz)) ajustes.voz = 'pf_dora';
const favoritas = new Set(ler('favoritas', []));
let pronuncias = ler('pronuncias', []);

let gravacao = null; // { texto, voz, wav, tempos, duracao, data }
let geracao = null; // { id, frases, audios }
let endereco = null;
let motor = null; // { nome, worker }
let amostra = null; // { id, voz, audios }
let proximoId = 1;

const audio = $('audio');
const roteiro = $('roteiro');
roteiro.value = ler('rascunho', MODELOS['Anúncio de imóvel']);

const paraFala = (texto) => prepararParaFala(aplicarPronuncias(texto, pronuncias));
const frasesDe = (texto, pausas = 1) =>
  dividirEmFrases(texto).map((f) => ({ ...f, fimDeLinha: f.pausa === 0.55, pausa: f.pausa * pausas, fala: paraFala(f.texto) }));

// ── Seções ───────────────────────────────────────────────────────────
function irPara(aba) {
  document.body.dataset.aba = aba;
  const largo = matchMedia('(min-width: 900px)').matches;
  for (const b of document.querySelectorAll('[data-ir]')) {
    const atual = b.dataset.ir === aba || (largo && aba === 'roteiro' && b.dataset.ir === 'vozes');
    atual ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  }
  if (aba !== 'vozes' && !largo) pararAmostra();
  if (aba === 'gravacoes') desenharGravacoes();
}
for (const b of document.querySelectorAll('[data-ir]')) b.onclick = () => irPara(b.dataset.ir);
matchMedia('(min-width: 900px)').onchange = () => irPara(document.body.dataset.aba);
$('ir-vozes').onclick = () => {
  irPara('vozes');
  $('lista-vozes').querySelector('.atual')?.scrollIntoView({ block: 'center' });
};

// ── Capa de cada voz: cor e desenho saem do nome dela ────────────────
const CORES = [[218, 232], [192, 212], [28, 8], [172, 198], [206, 238], [350, 336], [44, 22], [232, 252], [150, 176]];
function traco(id) {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const [a, b] = CORES[Math.max(0, VOZES.findIndex((v) => v.id === id)) % CORES.length];
  return { a, b, barras: [0, 1, 2, 3, 4].map((i) => 3 + ((h >> (i * 4 + 3)) % 8)) };
}
function pintarCapa(alvo, id) {
  const { a, b, barras } = traco(id);
  alvo.style.setProperty('--a', a);
  alvo.style.setProperty('--b', b);
  const d = barras.map((h, i) => `<path d="M${3 + i * 4.5} ${12 - h}v${h * 2}"/>`).join('');
  alvo.innerHTML = `<svg class="barras" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  return alvo;
}

// ── Roteiro ──────────────────────────────────────────────────────────
function atualizarTexto() {
  const texto = roteiro.value;
  const lido = paraFala(texto);
  const palavras = texto.trim() ? texto.trim().split(/\s+/).length : 0;
  const s = Math.round(lido.trim().split(/\s+/).length / (2.6 * ajustes.velocidade));
  $('contagem').textContent = palavras
    ? `${palavras} ${palavras === 1 ? 'palavra' : 'palavras'}, ${s < 60 ? `${Math.max(s, 1)} s` : `${Math.floor(s / 60)} min ${s % 60} s`}`
    : '';
  $('lido').textContent = lido;
  $('ver-lido').hidden = !palavras || lido === texto;
  if ($('ver-lido').hidden) mostrarLido(false);
  $('modelos').hidden = !!palavras || roteiro.hidden;
  $('acao-papel').hidden = !!geracao || (!gravacao && !palavras);
  if (!geracao) $('gerar').disabled = !dividirEmFrases(texto).length;
}
function mostrarLido(sim) {
  $('lido').hidden = !sim;
  $('ver-lido').setAttribute('aria-expanded', sim);
}
$('ver-lido').onclick = () => mostrarLido($('lido').hidden);

function trocarTexto(texto) {
  roteiro.value = texto;
  gravar('rascunho', texto);
  atualizarTexto();
}
for (const [nome, texto] of Object.entries(MODELOS)) {
  $('modelos').append(criar('button', { type: 'button', textContent: nome, onclick: () => trocarTexto(texto) }));
}

function mostrarLeitura(frases, prontas) {
  const alvo = $('leitura');
  alvo.replaceChildren();
  let p = criar('p');
  frases.forEach((f, i) => {
    p.append(criar('span', { className: `frase${i < prontas ? ' pronta' : ''}`, textContent: f.texto, dados: { i } }), ' ');
    if (f.fimDeLinha ?? f.pausa === 0.55) {
      alvo.append(p);
      p = criar('p');
    }
  });
  if (p.childNodes.length) alvo.append(p);
  roteiro.hidden = true;
  alvo.hidden = false;
}
function voltarAEditar() {
  audio.pause();
  $('leitura').hidden = true;
  roteiro.hidden = false;
  gravacao = null;
  desenhar();
}

// ── Estado da tela ───────────────────────────────────────────────────
function situacao(texto) {
  $('situacao').textContent = texto;
}
function progresso(p) {
  $('gerar').style.setProperty('--p', p);
}
function desenhar() {
  const gerando = !!geracao;
  $('tocador').hidden = !gravacao;
  $('gerar').classList.toggle('gerando', gerando);
  $('gerar-texto').textContent = gerando ? 'Parar' : gravacao ? 'Gerar de novo' : 'Gerar voz';
  $('acao-papel').textContent = gravacao ? 'Editar' : 'Limpar';
  $('leitura').classList.toggle('tocavel', !!gravacao);
  $('leitura').classList.remove('ouvindo');
  atualizarTexto();
}

// ── Motor de voz ─────────────────────────────────────────────────────
function desligarMotor() {
  motor?.worker.terminate();
  motor = null;
}
/** Um motor por vez, para caber na memória do celular. */
function ligarMotor(nome) {
  if (motor?.nome === nome) return motor.worker;
  desligarMotor();
  const worker = new Worker(new URL('./motor.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => (amostra && data.id === amostra.id ? receberAmostra(data) : receber(data));
  worker.onerror = (e) => {
    const m = { tipo: 'erro', id: geracao?.id ?? amostra?.id, mensagem: e.message || 'O motor de voz não abriu.' };
    amostra ? receberAmostra(m) : receber(m);
  };
  motor = { nome, worker };
  return worker;
}
function pedirVoz(id, frases, voz, velocidade) {
  const nome = motorDe(voz.a);
  ligarMotor(nome).postMessage({
    tipo: 'gerar',
    id,
    motor: nome,
    base: new URL('./', document.baseURI).href,
    frases,
    voz,
    velocidade,
    threads: self.crossOriginIsolated && !ehIOS ? Math.min(4, navigator.hardwareConcurrency || 1) : 1,
  });
}

function gerar() {
  const texto = roteiro.value.trim();
  const frases = frasesDe(texto, ajustes.pausas);
  if (!frases.length) return;
  pararAmostra();
  audio.pause();
  gravacao = null;
  const b = motorDe(ajustes.voz) === 'kokoro' ? ajustes.misturar || null : null;
  geracao = { id: proximoId++, texto, frases, audios: [], voz: { ...ajustes, misturar: b ?? '' } };
  mostrarLeitura(frases, 0);
  situacao(`Chamando ${nomeVoz(ajustes.voz)}…`);
  progresso(0);
  desenhar();
  pedirVoz(geracao.id, frases, { a: ajustes.voz, b, mistura: ajustes.mistura / 100 }, ajustes.velocidade);
}
function parar() {
  motor?.worker.postMessage({ tipo: 'parar' });
  geracao = null;
  situacao('');
  voltarAEditar();
}

async function receber(m) {
  if (!geracao || m.id !== geracao.id) return;
  const total = geracao.frases.length;
  if (m.tipo === 'baixando') {
    situacao(`Baixando a voz: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
    progresso(m.feito / m.total);
  } else if (m.tipo === 'pronto') {
    situacao(total === 1 ? 'Gravando…' : `Gravando 1 de ${total} frases`);
    progresso(0);
  } else if (m.tipo === 'frase') {
    geracao.audios[m.i] = m.audio;
    geracao.taxa = m.taxa;
    $('leitura').querySelector(`[data-i="${m.i}"]`)?.classList.add('pronta');
    progresso((m.i + 1) / total);
    if (m.i + 1 < total) situacao(`Gravando ${m.i + 2} de ${total} frases`);
  } else if (m.tipo === 'erro') {
    console.error(m.mensagem);
    desligarMotor();
    geracao = null;
    voltarAEditar();
    situacao(
      navigator.onLine
        ? 'A voz não foi gerada. Feche outras abas e tente de novo, ou escolha uma voz mais leve.'
        : 'Sem internet. A voz precisa ser baixada uma vez antes de funcionar offline.',
    );
  } else if (m.tipo === 'fim') {
    const { texto, frases, audios, voz, taxa } = geracao;
    const r = montar(frases.map((f, i) => ({ ...f, audio: audios[i] })), voz.velocidade, taxa);
    const nova = { texto, frases, voz, wav: paraWav(r.audio, taxa), tempos: r.tempos, duracao: r.duracao, data: Date.now() };
    geracao = null;
    abrirGravacao(nova);
    try {
      nova.id = await guardar(nova);
      if (document.body.dataset.aba === 'gravacoes') desenharGravacoes();
    } catch {
      situacao('Pronto, mas o aparelho está sem espaço para guardar. Baixe o áudio.');
    }
  }
}

function abrirGravacao(g) {
  gravacao = g;
  if (endereco) URL.revokeObjectURL(endereco);
  endereco = URL.createObjectURL(g.wav);
  audio.src = endereco;
  $('posicao').max = g.duracao;
  $('posicao').value = 0;
  mostrarLeitura(g.frases, g.frases.length);
  situacao('');
  desenhar();
  marcar();
  prepararOnda();
}

// ── Tocador com a onda do próprio áudio ──────────────────────────────
const relogio = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let falando = -1;
let onda = [];

async function prepararOnda() {
  const g = gravacao;
  const barras = Math.max(24, Math.floor($('onda').clientWidth / 5));
  const h = await alturas(g.wav, barras);
  if (g !== gravacao) return;
  onda = h;
  desenharOnda();
}
function desenharOnda() {
  const c = $('onda');
  const { clientWidth: w, clientHeight: h } = c;
  const dpr = devicePixelRatio || 1;
  if (c.width !== Math.round(w * dpr)) c.width = Math.round(w * dpr);
  if (c.height !== Math.round(h * dpr)) c.height = Math.round(h * dpr);
  const x = c.getContext('2d');
  x.setTransform(dpr, 0, 0, dpr, 0, 0);
  x.clearRect(0, 0, w, h);
  const passo = w / (onda.length || 1);
  const ate = gravacao ? audio.currentTime / gravacao.duracao : 0;
  onda.forEach((v, i) => {
    const alto = Math.max(3, v * (h - 6));
    x.fillStyle = (i + 0.5) / onda.length <= ate ? '#8fb2ff' : 'rgb(163 177 207 / 0.38)';
    x.beginPath();
    x.roundRect(i * passo, (h - alto) / 2, Math.max(2, passo - 2), alto, 2);
    x.fill();
  });
}
new ResizeObserver(() => gravacao && prepararOnda()).observe($('onda'));

function marcar() {
  if (!gravacao) return;
  const t = audio.currentTime;
  $('posicao').value = t;
  $('tempo').textContent = `${relogio(t)} / ${relogio(gravacao.duracao)}`;
  desenharOnda();
  const parado = audio.paused && t === 0;
  $('leitura').classList.toggle('ouvindo', !parado);
  const i = parado ? -1 : gravacao.tempos.findLastIndex((f) => t >= f.inicio - 0.02);
  const atual = $('leitura').querySelector('.falando');
  if (i === falando && atual) return;
  falando = i;
  atual?.classList.remove('falando');
  const s = $('leitura').querySelector(`[data-i="${i}"]`);
  s?.classList.add('falando');
  s?.scrollIntoView({ block: 'nearest' });
}
function acompanhar() {
  marcar();
  if (!audio.paused) requestAnimationFrame(acompanhar);
}
const botaoTocar = (tocando) => {
  $('tocar').replaceChildren(icone(tocando ? 'pausar' : 'tocar'));
  $('tocar').setAttribute('aria-label', tocando ? 'Pausar' : 'Ouvir');
};
audio.onplay = () => {
  pararAmostra();
  botaoTocar(true);
  acompanhar();
};
audio.onpause = audio.onended = () => {
  botaoTocar(false);
  if (audio.ended) audio.currentTime = 0;
};
audio.onseeked = marcar;
$('tocar').onclick = () => (audio.paused ? audio.play() : audio.pause());
$('posicao').oninput = (e) => {
  audio.currentTime = +e.target.value;
};
$('leitura').onclick = (e) => {
  const s = e.target.closest('.frase');
  if (!s || !gravacao) return;
  audio.currentTime = gravacao.tempos[s.dataset.i].inicio;
  audio.play();
};

// ── Saídas ───────────────────────────────────────────────────────────
const nomeArquivo = (g, ext) => {
  const t = g.texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return `${t.slice(0, 5).join('-') || 'timbre'}.${ext}`;
};
function baixar(blob, nome) {
  const a = criar('a', { href: URL.createObjectURL(blob), download: nome });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('baixar-mp3').onclick = async ({ currentTarget: b }) => {
  const g = gravacao;
  b.disabled = true;
  try {
    g.mp3 ??= await wavParaMp3(g.wav);
    baixar(g.mp3, nomeArquivo(g, 'mp3'));
  } finally {
    b.disabled = false;
  }
};
$('baixar-wav').onclick = () => baixar(gravacao.wav, nomeArquivo(gravacao, 'wav'));
$('baixar-srt').onclick = () => baixar(paraSrt(gravacao.tempos), nomeArquivo(gravacao, 'srt'));
$('compartilhar').hidden = !navigator.canShare?.({ files: [new File([''], 'a.wav', { type: 'audio/wav' })] });
$('compartilhar').onclick = async () => {
  // WAV já está pronto: o iPhone só aceita compartilhar logo após o toque.
  const f = new File([gravacao.wav], nomeArquivo(gravacao, 'wav'), { type: 'audio/wav' });
  try {
    await navigator.share({ files: [f] });
  } catch (e) {
    if (e.name !== 'AbortError') situacao('Não foi possível enviar. Baixe o arquivo.');
  }
};

// ── Gravações ────────────────────────────────────────────────────────
/** Botão que pede um segundo toque antes de apagar. */
function botaoExcluir(aoConfirmar) {
  const x = criar('button', { type: 'button', className: 'quieto', textContent: 'Excluir' });
  x.onclick = () => {
    if (x.textContent !== 'Excluir') return aoConfirmar();
    x.textContent = 'Confirmar';
    setTimeout(() => (x.textContent = 'Excluir'), 4000);
  };
  return x;
}
async function desenharGravacoes() {
  let itens = [];
  try {
    itens = await listar();
  } catch {}
  $('lista-gravacoes').replaceChildren(
    ...itens.map((g) => {
      const mistura = g.voz.misturar && g.voz.misturar !== g.voz.voz ? ` com ${nomeVoz(g.voz.misturar)}` : '';
      const quando = new Date(g.data).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const abrir = criar(
        'button',
        { type: 'button', className: 'abrir' },
        criar('span', { textContent: g.texto }),
        criar('small', { textContent: `${nomeVoz(g.voz.voz)}${mistura}, ${relogio(g.duracao)}, ${quando}` }),
      );
      abrir.onclick = () => {
        if (geracao) parar();
        audio.pause();
        trocarTexto(g.texto);
        abrirGravacao(g);
        irPara('roteiro');
      };
      return criar('li', { className: 'gravacao' }, pintarCapa(criar('span', { className: 'capa' }), g.voz.voz), abrir, botaoExcluir(async () => {
        await apagar(g.id);
        desenharGravacoes();
      }));
    }),
  );
  if (!itens.length) $('lista-gravacoes').append(criar('li', { className: 'vazio', textContent: 'Nada por aqui ainda. O que você gerar aparece nesta lista.' }));
}

// ── Amostras ─────────────────────────────────────────────────────────
const TEXTO_AMOSTRA = 'Oi! Esta é a minha voz. Vamos contar uma boa história juntos?';
const amostras = new Map(); // id -> endereço do áudio pronto
const tocaAmostra = new Audio();
const linhaDe = (id) => $('lista-vozes').querySelector(`[data-voz="${id}"]`);
const avisoVozes = (t) => ($('situacao-vozes').textContent = t);
let amostraTocando = null;

function fimDaAmostra() {
  if (amostraTocando) linhaDe(amostraTocando)?.classList.remove('tocando-amostra');
  amostraTocando = null;
}
tocaAmostra.onended = tocaAmostra.onpause = fimDaAmostra;
function pararAmostra() {
  tocaAmostra.pause();
  fimDaAmostra();
  if (amostra) {
    motor?.worker.postMessage({ tipo: 'parar' });
    linhaDe(amostra.voz)?.classList.remove('carregando');
    amostra = null;
  }
  avisoVozes('');
}
function tocarAmostra(id) {
  audio.pause();
  tocaAmostra.src = amostras.get(id);
  tocaAmostra
    .play()
    .then(() => {
      amostraTocando = id;
      linhaDe(id)?.classList.add('tocando-amostra');
    })
    // O iPhone só toca logo depois de um toque
    .catch(() => avisoVozes(`${nomeVoz(id)} está pronta. Toque nela de novo para ouvir.`));
}
function ouvirAmostra(id) {
  const repetir = amostraTocando === id;
  pararAmostra();
  if (repetir) return;
  if (geracao) return avisoVozes('Espere a gravação terminar para ouvir amostras.');
  if (amostras.has(id)) return tocarAmostra(id);
  const frases = frasesDe(TEXTO_AMOSTRA);
  amostra = { id: proximoId++, voz: id, audios: [], frases };
  linhaDe(id)?.classList.add('carregando');
  avisoVozes(`Chamando ${nomeVoz(id)}…`);
  pedirVoz(amostra.id, frases, { a: id, b: null, mistura: 0 }, 1);
}
function receberAmostra(m) {
  const { voz } = amostra;
  const nome = nomeVoz(voz);
  if (m.tipo === 'baixando') avisoVozes(`Baixando ${nome}: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
  else if (m.tipo === 'pronto') avisoVozes(`${nome} está se preparando…`);
  else if (m.tipo === 'frase') {
    amostra.audios[m.i] = m.audio;
    amostra.taxa = m.taxa;
  } else if (m.tipo === 'fim') {
    const { audios, taxa, frases } = amostra;
    const r = montar(frases.map((f, i) => ({ ...f, audio: audios[i] })), 1, taxa);
    amostras.set(voz, URL.createObjectURL(paraWav(r.audio, taxa)));
    amostra = null;
    linhaDe(voz)?.classList.remove('carregando');
    avisoVozes('');
    tocarAmostra(voz);
  } else if (m.tipo === 'erro') {
    console.error(m.mensagem);
    linhaDe(voz)?.classList.remove('carregando');
    amostra = null;
    desligarMotor();
    avisoVozes(navigator.onLine ? `${nome} não abriu neste aparelho. Escolha outra ou tente de novo.` : `Sem internet para baixar ${nome}.`);
  }
}

// ── Biblioteca de vozes ──────────────────────────────────────────────
let filtro = 'todas';
const simples = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function linhaDaVoz(v) {
  const capa = pintarCapa(criar('button', { type: 'button', className: 'capa' }), v.id);
  capa.setAttribute('aria-label', `Ouvir ${v.nome}, ${v.tipo}`);
  capa.append(icone('tocar', 'mini'));
  capa.onclick = () => ouvirAmostra(v.id);
  const escolher = criar('button', { type: 'button', className: 'escolher' }, criar('strong', { textContent: v.nome }), criar('small', { textContent: v.tipo }));
  escolher.setAttribute('aria-pressed', v.id === ajustes.voz);
  escolher.onclick = () => {
    if (geracao) return;
    mudar({ voz: v.id });
    if (document.body.dataset.aba === 'vozes') irPara('roteiro');
  };
  const favorita = criar('button', { type: 'button', className: 'favorita' }, icone('coracao'));
  favorita.setAttribute('aria-label', `Favoritar ${v.nome}, ${v.tipo}`);
  favorita.setAttribute('aria-pressed', favoritas.has(v.id));
  favorita.onclick = () => {
    favoritas.has(v.id) ? favoritas.delete(v.id) : favoritas.add(v.id);
    gravar('favoritas', [...favoritas]);
    favorita.setAttribute('aria-pressed', favoritas.has(v.id));
    if (filtro === 'favoritas') desenharVozes();
  };
  const classes = ['voz', v.id === ajustes.voz && 'atual', amostra?.voz === v.id && 'carregando', amostraTocando === v.id && 'tocando-amostra'];
  return criar('li', { className: classes.filter(Boolean).join(' '), dados: { voz: v.id } }, capa, escolher, favorita);
}
function desenharVozes() {
  const busca = simples($('busca').value.trim());
  const passa = (v) =>
    (filtro === 'todas' || (filtro === 'favoritas' ? favoritas.has(v.id) : v.tipo.startsWith(filtro))) &&
    simples(`${v.nome} ${v.tipo}`).includes(busca);
  const secoes = GRUPOS.map((g) => ({ ...g, vozes: g.vozes.filter(passa) }))
    .filter((g) => g.vozes.length)
    .map((g) => {
      const nota = criar('p', { className: 'nota', textContent: g.nota });
      if (g.link) nota.append(' ', criar('a', { textContent: g.link[0], href: g.link[1], target: '_blank', rel: 'noopener' }));
      return criar('section', {}, criar('h3', { textContent: g.nome }), nota, criar('ul', {}, ...g.vozes.map(linhaDaVoz)));
    });
  const vazio = filtro === 'favoritas' && !favoritas.size ? 'Toque no coração de uma voz para guardar aqui.' : 'Nenhuma voz com esse nome.';
  $('lista-vozes').replaceChildren(...(secoes.length ? secoes : [criar('p', { className: 'vazio', textContent: vazio })]));
  for (const b of $('filtros').children) b.setAttribute('aria-pressed', b.dataset.filtro === filtro);
}
$('filtros').onclick = (e) => {
  if (!e.target.dataset.filtro) return;
  filtro = e.target.dataset.filtro;
  desenharVozes();
};
$('busca').oninput = desenharVozes;

// ── Ajustes ──────────────────────────────────────────────────────────
function desenharAjustes() {
  const v = acharVoz(ajustes.voz);
  $('voz-nome').textContent = v.nome;
  $('voz-tipo').textContent = `Voz ${v.tipo}`;
  pintarCapa($('capa'), v.id);
  const { a, b } = traco(v.id);
  document.documentElement.style.setProperty('--v1', a);
  document.documentElement.style.setProperty('--v2', b);
  if (ajustes.misturar === ajustes.voz) ajustes.misturar = '';
  const podeMisturar = motorDe(v.id) === 'kokoro';
  $('linha-misturar').hidden = !podeMisturar;
  $('linha-mistura').hidden = !podeMisturar || !ajustes.misturar;
  $('misturar').replaceChildren(
    new Option('Nenhuma', ''),
    ...GRUPOS.map((g) => {
      const o = criar('optgroup', { label: g.nome });
      o.append(
        ...g.vozes
          .filter((x) => x.id !== v.id && motorDe(x.id) === 'kokoro')
          .map((x) => new Option(x.tipo.includes(',') ? `${x.nome} (${x.tipo.split(', ')[1]})` : x.nome, x.id)),
      );
      return o;
    }).filter((o) => o.children.length),
  );
  $('misturar').value = ajustes.misturar;
  $('mistura').value = ajustes.mistura;
  $('mistura-valor').textContent = `${ajustes.mistura}%`;
  $('velocidade').value = ajustes.velocidade;
  $('velocidade-valor').textContent = `${ajustes.velocidade.toLocaleString('pt-BR')}x`;
  $('pausas').value = ajustes.pausas;
}
function mudar(novo) {
  Object.assign(ajustes, novo);
  desenharAjustes();
  gravar('ajustes', ajustes);
  if (novo.voz) {
    for (const li of $('lista-vozes').querySelectorAll('.voz')) {
      li.classList.toggle('atual', li.dataset.voz === novo.voz);
      li.querySelector('.escolher').setAttribute('aria-pressed', li.dataset.voz === novo.voz);
    }
  }
  atualizarTexto();
}
$('misturar').onchange = (e) => mudar({ misturar: e.target.value });
$('mistura').oninput = (e) => mudar({ mistura: +e.target.value });
$('velocidade').oninput = (e) => mudar({ velocidade: +e.target.value });
$('pausas').onchange = (e) => mudar({ pausas: +e.target.value });

// ── Pronúncia e sobre ────────────────────────────────────────────────
function mudarPronuncias(lista) {
  pronuncias = lista;
  gravar('pronuncias', lista);
  $('lista-pronuncia').replaceChildren(
    ...lista.map((p) =>
      criar('li', {}, criar('span', { textContent: `${p.de}: ${p.para}` }), criar('button', {
        type: 'button',
        className: 'quieto',
        textContent: 'Remover',
        onclick: () => mudarPronuncias(pronuncias.filter((x) => x !== p)),
      })),
    ),
  );
  atualizarTexto();
}
$('nova-pronuncia').onsubmit = (e) => {
  e.preventDefault();
  const de = $('p-de').value.trim();
  const para = $('p-para').value.trim();
  if (!de || !para) return;
  mudarPronuncias([{ de, para }, ...pronuncias.filter((p) => p.de.toLowerCase() !== de.toLowerCase())]);
  e.target.reset();
  $('p-de').focus();
};
for (const [botao, janela] of [['abrir-pronuncia', 'pronuncia'], ['abrir-sobre', 'sobre']]) {
  $(botao).onclick = () => $(janela).showModal();
  // Com chaves: devolver false aqui cancelaria os cliques em links e formulários
  $(janela).onclick = (e) => {
    if (e.target === $(janela) || 'fechar' in e.target.dataset) $(janela).close();
  };
}

// ── Início ───────────────────────────────────────────────────────────
roteiro.oninput = () => {
  gravar('rascunho', roteiro.value);
  situacao('');
  atualizarTexto();
};
$('acao-papel').onclick = () => {
  if (gravacao) voltarAEditar();
  else trocarTexto('');
  roteiro.focus();
};
$('gerar').onclick = () => (geracao ? parar() : gerar());
document.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !geracao) gerar();
};

desenharVozes();
desenharAjustes();
mudarPronuncias(pronuncias);
desenhar();
irPara('roteiro');

// Aplicativo instalável, offline e com mais núcleos do processador
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('sw.js').then(async () => {
    await navigator.serviceWorker.ready;
    if (self.crossOriginIsolated || ehIOS || sessionStorage.getItem('timbre:recarregado') || geracao || gravacao || amostra) return;
    sessionStorage.setItem('timbre:recarregado', '1');
    location.reload();
  }).catch(console.error);
}
