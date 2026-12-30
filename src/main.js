import '@fontsource-variable/instrument-sans';
import './estilo.css';
import { montar, paraSrt, paraWav, wavParaMp3 } from './audio.js';
import { apagar, guardar, listar } from './guardar.js';
import { dividirEmFrases, prepararParaFala } from './texto.js';
import { acharVoz, GRUPOS, motorDe } from './vozes.js';

const $ = (id) => document.getElementById(id);
const nomeVoz = (id) => acharVoz(id)?.nome ?? '';
const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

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
const EXEMPLO =
  'Apartamento de 120 m² na Av. Paulista, com 3 dorms e 2 vagas, por R$ 850.000. Visitas das 9h às 17h30. Vem conhecer!';
const ajustes = { voz: 'pf_dora', misturar: '', mistura: 50, velocidade: 1, ...ler('ajustes', {}) };
if (!acharVoz(ajustes.voz)) ajustes.voz = 'pf_dora';

let gravacao = null; // { texto, voz, wav, tempos, duracao, data }
let geracao = null; // { id, frases, audios }
let endereco = null;
let motor = null; // { nome, worker }
let amostra = null; // { id, voz, audios }
let proximoId = 1;

const audio = $('audio');
const roteiro = $('roteiro');
roteiro.value = ler('rascunho', EXEMPLO);

// ── Roteiro ──────────────────────────────────────────────────────────
function atualizarTexto() {
  const texto = roteiro.value;
  const palavras = texto.trim() ? texto.trim().split(/\s+/).length : 0;
  const lido = prepararParaFala(texto);
  const s = Math.round(lido.trim().split(/\s+/).length / (2.6 * ajustes.velocidade));
  $('contagem').textContent = palavras
    ? `${palavras} ${palavras === 1 ? 'palavra' : 'palavras'}, cerca de ${s < 60 ? `${Math.max(s, 1)} s` : `${Math.floor(s / 60)} min ${s % 60} s`}`
    : '';
  $('previa').hidden = lido === texto;
  $('previa-texto').textContent = lido;
  if (!geracao) $('gerar').disabled = !dividirEmFrases(texto).length;
}

function mostrarLeitura(frases, prontas) {
  const alvo = $('leitura');
  alvo.replaceChildren();
  let p = document.createElement('p');
  frases.forEach((f, i) => {
    const s = document.createElement('span');
    s.className = `frase${i < prontas ? ' pronta' : ''}`;
    s.dataset.i = i;
    s.textContent = f.texto;
    p.append(s, ' ');
    if (f.pausa === 0.55 || i === frases.length - 1) {
      alvo.append(p);
      p = document.createElement('p');
    }
  });
  roteiro.hidden = true;
  alvo.hidden = false;
  $('previa').hidden = true;
}

function voltarAEditar() {
  audio.pause();
  $('leitura').hidden = true;
  roteiro.hidden = false;
  gravacao = null;
  desenhar();
  atualizarTexto();
}

// ── Estado da tela ───────────────────────────────────────────────────
function situacao(texto, erro = false) {
  $('situacao').textContent = texto;
  $('situacao').classList.toggle('erro', erro);
}

function desenhar() {
  const gerando = !!geracao;
  $('tocador').hidden = $('saidas').hidden = !gravacao;
  $('progresso').hidden = !gerando;
  $('abrir-vozes').disabled = gerando;
  $('gerar').textContent = gerando ? 'Parar' : gravacao ? 'Gerar de novo' : 'Gerar voz';
  $('gerar').classList.toggle('parar', gerando || !!gravacao);
  $('acao-papel').textContent = gerando ? '' : gravacao ? 'Editar texto' : 'Limpar';
  $('acao-papel').hidden = gerando;
  $('leitura').classList.toggle('tocavel', !!gravacao);
}

// ── Geração ──────────────────────────────────────────────────────────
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
const mb = (n) => Math.round(n / 1048576);

function gerar() {
  const texto = roteiro.value.trim();
  const frases = dividirEmFrases(texto);
  if (!frases.length) return;
  audio.pause();
  gravacao = null;
  geracao = { id: proximoId++, texto, frases, audios: [], voz: { ...ajustes } };
  mostrarLeitura(frases, 0);
  situacao('Preparando a voz…');
  $('progresso').removeAttribute('value');
  desenhar();
  const b = motorDe(ajustes.voz) === 'kokoro' && ajustes.misturar !== ajustes.voz ? ajustes.misturar || null : null;
  geracao.voz.misturar = b ?? '';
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
  if (m.tipo === 'baixando') {
    situacao(`Baixando a voz: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
    $('progresso').value = m.feito / m.total;
    return;
  }
  const total = geracao.frases.length;
  if (m.tipo === 'pronto') {
    situacao(total === 1 ? 'Gravando…' : `Gravando 1 de ${total} frases`);
    $('progresso').value = 0;
  } else if (m.tipo === 'frase') {
    geracao.audios[m.i] = m.audio;
    geracao.taxa = m.taxa;
    $('leitura').querySelector(`[data-i="${m.i}"]`)?.classList.add('pronta');
    $('progresso').value = (m.i + 1) / total;
    if (m.i + 1 < total) situacao(`Gravando ${m.i + 2} de ${total} frases`);
  } else if (m.tipo === 'erro') {
    console.error(m.mensagem);
    desligarMotor();
    geracao = null;
    voltarAEditar();
    situacao(
      navigator.onLine
        ? 'A voz não foi gerada. Feche outras abas e toque em Gerar voz de novo.'
        : 'Sem internet. A voz precisa ser baixada uma vez antes de funcionar offline.',
      true,
    );
  } else if (m.tipo === 'fim') {
    const { texto, frases, audios, voz, taxa } = geracao;
    const r = montar(frases.map((f, i) => ({ ...f, audio: audios[i] })), voz.velocidade, taxa);
    const nova = {
      texto,
      frases,
      voz,
      wav: paraWav(r.audio, taxa),
      tempos: r.tempos,
      duracao: r.duracao,
      data: Date.now(),
    };
    geracao = null;
    abrirGravacao(nova);
    try {
      nova.id = await guardar(nova);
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
}

// ── Tocador ──────────────────────────────────────────────────────────
const relogio = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let falando = -1;
function marcar() {
  if (!gravacao) return;
  const t = audio.currentTime;
  $('posicao').value = t;
  $('tempo').textContent = `${relogio(t)} / ${relogio(gravacao.duracao)}`;
  const i = audio.paused && t === 0 ? -1 : gravacao.tempos.findLastIndex((f) => t >= f.inicio - 0.02);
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
audio.onplay = () => {
  $('tocar').classList.add('tocando');
  $('tocar').setAttribute('aria-label', 'Pausar');
  acompanhar();
};
audio.onpause = audio.onended = () => {
  $('tocar').classList.remove('tocando');
  $('tocar').setAttribute('aria-label', 'Ouvir');
  if (audio.ended) audio.currentTime = 0;
};
audio.onseeked = marcar;
const alternar = () => (audio.paused ? audio.play() : audio.pause());
$('tocar').onclick = alternar;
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
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function mp3() {
  gravacao.mp3 ??= await wavParaMp3(gravacao.wav);
  return new File([gravacao.mp3], nomeArquivo(gravacao, 'mp3'), { type: 'audio/mpeg' });
}
$('baixar-mp3').onclick = async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    const f = await mp3();
    baixar(f, f.name);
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
    if (e.name !== 'AbortError') situacao('Não foi possível compartilhar. Baixe o arquivo.', true);
  }
};

// ── Gravações ────────────────────────────────────────────────────────
async function desenharLista() {
  const ul = $('lista-gravacoes');
  let itens = [];
  try {
    itens = await listar();
  } catch {}
  ul.replaceChildren(
    ...itens.map((g) => {
      const li = document.createElement('li');
      const abrir = Object.assign(document.createElement('button'), { type: 'button', className: 'abrir' });
      const titulo = Object.assign(document.createElement('span'), { textContent: g.texto });
      const mistura = g.voz.misturar && g.voz.misturar !== g.voz.voz ? ` com ${nomeVoz(g.voz.misturar)}` : '';
      const quando = new Date(g.data).toLocaleString('pt-BR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      abrir.append(titulo, Object.assign(document.createElement('small'), {
        textContent: `${nomeVoz(g.voz.voz)}${mistura}, ${relogio(g.duracao)}, ${quando}`,
      }));
      abrir.onclick = () => {
        if (geracao) parar();
        audio.pause();
        roteiro.value = g.texto;
        gravar('rascunho', g.texto);
        atualizarTexto();
        abrirGravacao(g);
        $('gravacoes').close();
      };
      const x = Object.assign(document.createElement('button'), { type: 'button', className: 'texto', textContent: 'Excluir' });
      x.onclick = async () => {
        if (x.textContent === 'Excluir') {
          x.textContent = 'Confirmar';
          setTimeout(() => (x.textContent = 'Excluir'), 4000);
          return;
        }
        await apagar(g.id);
        desenharLista();
      };
      li.append(abrir, x);
      return li;
    }),
  );
  if (!itens.length) {
    ul.append(Object.assign(document.createElement('li'), { className: 'vazia', textContent: 'Nada por aqui ainda. O que você gerar aparece nesta lista.' }));
  }
}
$('abrir-gravacoes').onclick = async () => {
  await desenharLista();
  $('gravacoes').showModal();
};
$('fechar-gravacoes').onclick = () => $('gravacoes').close();
$('gravacoes').onclick = (e) => e.target === $('gravacoes') && $('gravacoes').close();

// ── Ajustes de voz ───────────────────────────────────────────────────
function desenharAjustes() {
  const v = acharVoz(ajustes.voz);
  $('voz-nome').textContent = v.nome;
  $('voz-tipo').textContent = v.tipo;
  const mistura = motorDe(v.id) === 'kokoro';
  $('linha-misturar').hidden = !mistura;
  if (ajustes.misturar === ajustes.voz) ajustes.misturar = '';
  $('misturar').replaceChildren(
    new Option('Nenhuma', ''),
    ...GRUPOS.map((g) => {
      const o = document.createElement('optgroup');
      o.label = g.nome;
      o.append(...g.vozes.filter((x) => x.id !== v.id && motorDe(x.id) === 'kokoro').map((x) => new Option(x.tipo.includes(',') ? `${x.nome} (${x.tipo.split(', ')[1]})` : x.nome, x.id)));
      return o;
    }).filter((o) => o.children.length),
  );
  $('misturar').value = ajustes.misturar;
  $('linha-mistura').hidden = !mistura || !ajustes.misturar;
  $('mistura').value = ajustes.mistura;
  $('mistura-valor').textContent = `${ajustes.mistura}%`;
  $('velocidade').value = ajustes.velocidade;
  $('velocidade-valor').textContent = `${ajustes.velocidade.toLocaleString('pt-BR')}x`;
}
function mudar(novo) {
  Object.assign(ajustes, novo);
  gravar('ajustes', ajustes);
  desenharAjustes();
  atualizarContagem();
}
const atualizarContagem = () => roteiro.hidden || atualizarTexto();

// ── Lista de vozes, com amostra ──────────────────────────────────────
const TEXTO_AMOSTRA = 'Oi! Esta é a minha voz. Vamos contar uma boa história juntos?';
const amostras = new Map(); // id -> endereço do áudio pronto
const tocaAmostra = new Audio();
const botaoOuvir = (id) => $('lista-vozes').querySelector(`[data-ouvir="${id}"]`);

function pararAmostra() {
  tocaAmostra.pause();
  if (amostra) {
    motor?.worker.postMessage({ tipo: 'parar' });
    const b = botaoOuvir(amostra.voz);
    if (b) b.textContent = 'Ouvir';
    amostra = null;
  }
  $('situacao-vozes').textContent = '';
}
function tocarAmostra(id) {
  tocaAmostra.src = amostras.get(id);
  tocaAmostra.play().catch(() => {
    // O iPhone só toca logo depois de um toque
    $('situacao-vozes').textContent = `${nomeVoz(id)} está pronta. Toque em Ouvir de novo.`;
  });
}
function ouvirAmostra(id) {
  pararAmostra();
  if (amostras.has(id)) return tocarAmostra(id);
  amostra = { id: proximoId++, voz: id, audios: [] };
  botaoOuvir(id).textContent = 'Aguarde';
  $('situacao-vozes').textContent = `Preparando ${nomeVoz(id)}…`;
  pedirVoz(amostra.id, dividirEmFrases(TEXTO_AMOSTRA), { a: id, b: null, mistura: 0 }, 1);
}
function receberAmostra(m) {
  const nome = nomeVoz(amostra.voz);
  if (m.tipo === 'baixando') $('situacao-vozes').textContent = `Baixando ${nome}: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`;
  else if (m.tipo === 'pronto') $('situacao-vozes').textContent = `Preparando ${nome}…`;
  else if (m.tipo === 'frase') {
    amostra.audios[m.i] = m.audio;
    amostra.taxa = m.taxa;
  } else if (m.tipo === 'fim') {
    const { voz, audios, taxa } = amostra;
    const r = montar(dividirEmFrases(TEXTO_AMOSTRA).map((f, i) => ({ ...f, audio: audios[i] })), 1, taxa);
    amostras.set(voz, URL.createObjectURL(paraWav(r.audio, taxa)));
    amostra = null;
    botaoOuvir(voz).textContent = 'Ouvir';
    $('situacao-vozes').textContent = '';
    tocarAmostra(voz);
  } else if (m.tipo === 'erro') {
    console.error(m.mensagem);
    botaoOuvir(amostra.voz).textContent = 'Ouvir';
    amostra = null;
    desligarMotor();
    $('situacao-vozes').textContent = navigator.onLine
      ? `${nome} não abriu neste aparelho. Escolha outra voz ou tente de novo.`
      : `Sem internet para baixar ${nome}.`;
  }
}

for (const g of GRUPOS) {
  const s = document.createElement('section');
  const nota = Object.assign(document.createElement('p'), { className: 'nota', textContent: g.nota });
  if (g.link) nota.append(' ', Object.assign(document.createElement('a'), { textContent: g.link[0], href: g.link[1], target: '_blank', rel: 'noopener' }));
  const ul = document.createElement('ul');
  for (const v of g.vozes) {
    const li = Object.assign(document.createElement('li'), { className: 'voz' });
    const escolher = Object.assign(document.createElement('button'), { type: 'button', className: 'escolher' });
    escolher.dataset.voz = v.id;
    escolher.append(Object.assign(document.createElement('strong'), { textContent: v.nome }), Object.assign(document.createElement('small'), { textContent: v.tipo }));
    escolher.onclick = () => {
      mudar({ voz: v.id });
      $('vozes').close();
    };
    const ouvir = Object.assign(document.createElement('button'), { type: 'button', className: 'texto', textContent: 'Ouvir' });
    ouvir.dataset.ouvir = v.id;
    ouvir.setAttribute('aria-label', `Ouvir ${v.nome}, ${v.tipo}`);
    ouvir.onclick = () => ouvirAmostra(v.id);
    li.append(escolher, ouvir);
    ul.append(li);
  }
  s.append(Object.assign(document.createElement('h3'), { textContent: g.nome }), nota, ul);
  $('lista-vozes').append(s);
}
$('abrir-vozes').onclick = () => {
  if (geracao) return;
  audio.pause();
  for (const b of $('lista-vozes').querySelectorAll('[data-voz]')) b.setAttribute('aria-pressed', b.dataset.voz === ajustes.voz);
  $('vozes').showModal();
  $('lista-vozes').querySelector('[aria-pressed="true"]').scrollIntoView({ block: 'center' });
};
$('vozes').onclose = pararAmostra;
$('fechar-vozes').onclick = () => $('vozes').close();
$('vozes').onclick = (e) => e.target === $('vozes') && $('vozes').close();

$('misturar').onchange = (e) => mudar({ misturar: e.target.value });
$('mistura').oninput = (e) => mudar({ mistura: +e.target.value });
$('velocidade').oninput = (e) => mudar({ velocidade: +e.target.value });

roteiro.oninput = () => {
  gravar('rascunho', roteiro.value);
  situacao('');
  atualizarTexto();
};
$('acao-papel').onclick = () => {
  if (gravacao) voltarAEditar();
  else {
    roteiro.value = '';
    gravar('rascunho', '');
    atualizarTexto();
  }
  roteiro.focus();
};
$('gerar').onclick = () => (geracao ? parar() : gerar());

desenharAjustes();
desenhar();
atualizarTexto();

// ── Aplicativo instalável, offline e com mais núcleos do processador ─
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('sw.js').then(async () => {
    await navigator.serviceWorker.ready;
    if (self.crossOriginIsolated || ehIOS || sessionStorage.getItem('timbre:recarregado') || geracao || gravacao) return;
    sessionStorage.setItem('timbre:recarregado', '1');
    location.reload();
  }).catch(console.error);
}
