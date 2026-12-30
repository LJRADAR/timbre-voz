import '@fontsource-variable/instrument-sans';
import './estilo.css';
import { montar, paraSrt, paraWav, wavParaMp3 } from './audio.js';
import { apagar, guardar, listar } from './guardar.js';
import { dividirEmFrases, prepararParaFala } from './texto.js';

const $ = (id) => document.getElementById(id);
const VOZES = [
  { id: 'pf_dora', nome: 'Dora', tipo: 'feminina' },
  { id: 'pm_alex', nome: 'Alex', tipo: 'masculina' },
  { id: 'pm_santa', nome: 'Noel', tipo: 'masculina' },
];
const nomeVoz = (id) => VOZES.find((v) => v.id === id)?.nome ?? '';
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

let gravacao = null; // { texto, voz, wav, tempos, duracao, data }
let geracao = null; // { id, frases, audios }
let endereco = null;
let motor = null;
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
  $('gerar').textContent = gerando ? 'Parar' : gravacao ? 'Gerar de novo' : 'Gerar voz';
  $('gerar').classList.toggle('parar', gerando || !!gravacao);
  $('acao-papel').textContent = gerando ? '' : gravacao ? 'Editar texto' : 'Limpar';
  $('acao-papel').hidden = gerando;
  $('leitura').classList.toggle('tocavel', !!gravacao);
}

// ── Geração ──────────────────────────────────────────────────────────
function ligarMotor() {
  if (motor) return motor;
  motor = new Worker(new URL('./motor.worker.js', import.meta.url), { type: 'module' });
  motor.onmessage = ({ data }) => receber(data);
  motor.onerror = (e) => receber({ tipo: 'erro', id: geracao?.id, mensagem: e.message || 'O motor de voz não abriu.' });
  return motor;
}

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
  const b = ajustes.misturar && ajustes.misturar !== ajustes.voz ? ajustes.misturar : null;
  ligarMotor().postMessage({
    tipo: 'gerar',
    id: geracao.id,
    base: new URL('./', document.baseURI).href,
    frases,
    voz: { a: ajustes.voz, b, mistura: ajustes.mistura / 100 },
    velocidade: ajustes.velocidade,
    threads: self.crossOriginIsolated && !ehIOS ? Math.min(4, navigator.hardwareConcurrency || 1) : 1,
  });
}

function parar() {
  motor?.postMessage({ tipo: 'parar' });
  geracao = null;
  situacao('');
  voltarAEditar();
}

async function receber(m) {
  if (!geracao) return;
  if (m.tipo === 'baixando') {
    const mb = (n) => Math.round(n / 1048576);
    situacao(`Baixando a voz: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
    $('progresso').value = m.feito / m.total;
    return;
  }
  if (m.id !== geracao.id) return;
  const total = geracao.frases.length;
  if (m.tipo === 'pronto') {
    situacao(total === 1 ? 'Gravando…' : `Gravando 1 de ${total} frases`);
    $('progresso').value = 0;
  } else if (m.tipo === 'frase') {
    geracao.audios[m.i] = m.audio;
    $('leitura').querySelector(`[data-i="${m.i}"]`)?.classList.add('pronta');
    $('progresso').value = (m.i + 1) / total;
    if (m.i + 1 < total) situacao(`Gravando ${m.i + 2} de ${total} frases`);
  } else if (m.tipo === 'erro') {
    console.error(m.mensagem);
    motor?.terminate();
    motor = null;
    geracao = null;
    voltarAEditar();
    situacao(
      navigator.onLine
        ? 'A voz não foi gerada. Feche outras abas e toque em Gerar voz de novo.'
        : 'Sem internet. A voz precisa ser baixada uma vez antes de funcionar offline.',
      true,
    );
  } else if (m.tipo === 'fim') {
    const { texto, frases, audios, voz } = geracao;
    const r = montar(frases.map((f, i) => ({ ...f, audio: audios[i] })), voz.velocidade);
    const nova = {
      texto,
      frases,
      voz,
      wav: paraWav(r.audio),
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
  const outras = VOZES.filter((v) => v.id !== ajustes.voz);
  if (!outras.some((v) => v.id === ajustes.misturar)) ajustes.misturar = '';
  $('misturar').replaceChildren(new Option('Nenhuma', ''), ...outras.map((v) => new Option(v.nome, v.id)));
  $('misturar').value = ajustes.misturar;
  $('linha-mistura').hidden = !ajustes.misturar;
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
for (const v of VOZES) {
  const l = document.createElement('label');
  const r = Object.assign(document.createElement('input'), { type: 'radio', name: 'voz', value: v.id, checked: v.id === ajustes.voz });
  r.onchange = () => mudar({ voz: v.id });
  l.append(r, Object.assign(document.createElement('strong'), { textContent: v.nome }), Object.assign(document.createElement('small'), { textContent: v.tipo }));
  $('vozes').append(l);
}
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
