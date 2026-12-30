// Tela de vídeo: ouvir as falas, escolher uma voz por pessoa e trocar o som.
import { paraSrt } from '../audio.js';
import * as motor from '../motor.js';
import { acharVoz } from '../vozes.js';
import { abrirSom, misturar, paraOuvir, trocarSom } from './arquivo.js';
import { espaco, montarFalas, posicionar, tomMedio, velocidadeIdeal } from './falas.js';

const MAX_SEGUNDOS = 185;
const MULHERES = ['pf_dora', 'if_sara', 'ff_siwis'];
const HOMENS = ['pm_alex', 'pm_santa', 'piper:faber'];

export function criarEstudio({ $, criar, pintarCapa, baixar, paraFala, marcarVozAtual, mb, relogio, antesDeGerar, mostrarVozes }) {
  const video = $('previa-video');
  let projeto = null; // { arquivo, som, duracao, pessoas: [{ voz }], falas, antes, depois }
  let selecionada = 0;
  let trabalho = null; // { cancelar }
  let prontas = new Map(); // "voz|texto|velocidade" -> { audio, taxa }

  const situacao = (t) => ($('situacao-video').textContent = t);
  const progresso = (p) => $('trocar-vozes').style.setProperty('--p', p);
  class Parado extends Error {}

  // ── Entrada ──
  $('qualidade').value = motor.ehIOS ? 'rapido' : 'preciso';
  $('arquivo').onchange = (e) => {
    const [f] = e.target.files;
    e.target.value = '';
    if (f) abrir(f);
  };
  const soltar = $('soltar');
  soltar.ondragover = (e) => {
    e.preventDefault();
    soltar.classList.add('sobre');
  };
  soltar.ondragleave = () => soltar.classList.remove('sobre');
  soltar.ondrop = (e) => {
    e.preventDefault();
    soltar.classList.remove('sobre');
    if (e.dataTransfer.files[0]) abrir(e.dataTransfer.files[0]);
  };

  function fechar() {
    trabalho?.cancelar();
    video.pause();
    video.removeAttribute('src');
    video.load();
    for (const e of [projeto?.antes, projeto?.depois]) if (e) URL.revokeObjectURL(e);
    projeto = null;
    prontas = new Map();
    $('mesa').hidden = true;
    $('entrada').hidden = false;
  }
  $('outro-video').onclick = fechar;

  /** Roda uma tarefa longa que o botão "Parar" pode interromper. */
  async function trabalhar(tarefa) {
    let cancelar;
    const parada = new Promise((_, falha) => {
      cancelar = () => falha(new Parado());
    });
    parada.catch(() => {});
    const limpar = [];
    const meu = { cancelar };
    trabalho = meu;
    desenhar();
    try {
      await tarefa((p) => Promise.race([p, parada]), limpar);
    } catch (e) {
      if (e instanceof Parado) {
        if (trabalho === meu) situacao('');
      } else {
        console.error(e);
        situacao(e.aviso ?? 'Algo não deu certo com este vídeo. Tente de novo ou traga outro.');
      }
    } finally {
      for (const f of limpar) f();
      if (trabalho === meu) trabalho = null;
      progresso(0);
      desenhar();
    }
  }
  const erro = (aviso, causa) => Object.assign(new Error(aviso, { cause: causa }), { aviso });

  async function abrir(arquivo) {
    if (!antesDeGerar()) return;
    fechar();
    projeto = { arquivo, som: null, duracao: 0, pessoas: [], falas: [], antes: URL.createObjectURL(arquivo), depois: null, tempos: null };
    const meu = projeto;
    selecionada = 0;
    video.src = projeto.antes;
    $('entrada').hidden = true;
    $('mesa').hidden = false;
    await trabalhar(async (ate, limpar) => {
      situacao('Abrindo o vídeo…');
      const som = await ate(abrirSom(arquivo)).catch((e) => {
        throw e instanceof Parado ? e : erro('Não encontrei som neste vídeo. Confira se ele toca com áudio.', e);
      });
      if (som.duration > MAX_SEGUNDOS) throw erro('Este vídeo passa de 3 minutos. Corte em partes menores e traga uma de cada vez.');
      meu.som = som;
      meu.duracao = som.duration;
      const mono = await ate(paraOuvir(som));
      motor.desligar(); // libera memória para o reconhecimento
      const ouvinte = new Worker(new URL('./ouvir.worker.js', import.meta.url), { type: 'module' });
      limpar.push(() => ouvinte.terminate());
      situacao('Preparando para ouvir…');
      const { palavras, turnos } = await ate(
        new Promise((ok, falha) => {
          ouvinte.onerror = (e) => falha(erro('O reconhecimento não abriu neste aparelho. Tente o modo Rápido.', e));
          ouvinte.onmessage = ({ data: m }) => {
            if (m.tipo === 'baixando') {
              situacao(`Baixando o reconhecimento: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
              progresso(m.feito / m.total);
            } else if (m.tipo === 'ouvindo') {
              situacao('Ouvindo as falas…');
              progresso(0);
            } else if (m.tipo === 'separando') situacao('Separando quem fala…');
            else if (m.tipo === 'erro') falha(erro('O reconhecimento não funcionou. Feche outras abas ou tente o modo Rápido.', m.mensagem));
            else ok(m);
          };
          ouvinte.postMessage({ som: mono, qualidade: $('qualidade').value, threads: motor.threads() });
        }),
      );
      meu.falas = montarFalas(palavras, turnos, meu.duracao);
      const quantas = Math.max(0, ...meu.falas.map((f) => f.pessoa + 1));
      const usadas = new Set();
      meu.pessoas = Array.from({ length: quantas }, (_, i) => {
        const tom = tomMedio(mono, 16000, meu.falas.filter((f) => f.pessoa === i));
        const lista = tom && tom > 165 ? MULHERES : HOMENS;
        const voz = lista.find((v) => !usadas.has(v)) ?? lista[0];
        usadas.add(voz);
        return { voz };
      });
      situacao(
        meu.falas.length
          ? 'Confira os textos e a voz de cada pessoa. Depois, troque as vozes.'
          : 'Não encontrei falas neste vídeo. Tente o modo Preciso ou traga outro vídeo.',
      );
    });
  }

  // ── Pessoas e falas ──
  function mudou() {
    if (projeto?.depois) situacao('Você mudou algo. Troque as vozes de novo para atualizar o vídeo.');
  }
  function desenharPessoas() {
    $('pessoas').replaceChildren(
      ...projeto.pessoas.map(({ voz }, i) => {
        const v = acharVoz(voz);
        return criar(
          'button',
          {
            type: 'button',
            className: `pessoa${i === selecionada && projeto.pessoas.length > 1 ? ' escolhida' : ''}`,
            disabled: !!trabalho,
            onclick() {
              selecionada = i;
              desenharPessoas();
              marcarVozAtual();
              mostrarVozes();
            },
          },
          pintarCapa(criar('span', { className: 'capa' }), voz),
          criar('span', {}, criar('small', { textContent: `Pessoa ${i + 1}` }), criar('strong', { textContent: v.nome })),
          criar('span', { className: 'muda', textContent: 'Trocar voz' }),
        );
      }),
    );
  }
  const crescer = (t) => {
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  };
  function desenharFalas() {
    const { falas, pessoas } = projeto;
    $('falas').replaceChildren(
      ...falas.map((f, i) => {
        const texto = criar('textarea', { value: f.texto, rows: 1, disabled: !!trabalho, maxLength: 400 });
        texto.setAttribute('aria-label', `Fala ${i + 1}`);
        texto.oninput = () => {
          f.texto = texto.value;
          crescer(texto);
          mudou();
        };
        const quem = criar('select', { disabled: !!trabalho });
        quem.setAttribute('aria-label', `Quem diz a fala ${i + 1}`);
        quem.append(...pessoas.map((p, n) => new Option(`Pessoa ${n + 1}`, n)), new Option('Outra pessoa', 'nova'));
        quem.value = f.pessoa;
        quem.onchange = () => {
          if (quem.value === 'nova') pessoas.push({ voz: [...HOMENS, ...MULHERES].find((v) => !pessoas.some((p) => p.voz === v)) ?? HOMENS[0] });
          f.pessoa = quem.value === 'nova' ? pessoas.length - 1 : +quem.value;
          mudou();
          desenhar();
        };
        const li = criar(
          'li',
          { className: 'fala' },
          criar('button', {
            type: 'button',
            className: 'momento',
            textContent: relogio(f.inicio),
            onclick() {
              video.currentTime = f.inicio;
              video.play();
            },
          }),
          quem,
          criar('button', {
            type: 'button',
            className: 'quieto',
            textContent: 'Tirar',
            disabled: !!trabalho,
            onclick() {
              falas.splice(i, 1);
              mudou();
              desenhar();
            },
          }),
          texto,
        );
        if (f.longa) li.append(criar('p', { className: 'aviso', textContent: 'Esta fala ficou comprida para o tempo do vídeo. Encurte o texto.' }));
        return li;
      }),
    );
    for (const t of $('falas').querySelectorAll('textarea')) crescer(t);
  }
  function mostrarLado(lado) {
    const url = projeto[lado];
    if (video.src !== url) {
      const t = video.currentTime;
      const tocava = !video.paused;
      video.src = url;
      video.currentTime = t;
      if (tocava) video.play().catch(() => {});
    }
    for (const b of $('lados').children) b.setAttribute('aria-pressed', b.dataset.lado === lado);
  }
  $('lados').onclick = (e) => {
    if (e.target.dataset.lado) mostrarLado(e.target.dataset.lado);
  };
  function desenhar() {
    if (!projeto) return;
    const ocupado = !!trabalho;
    desenharPessoas();
    desenharFalas();
    $('linha-fundo').hidden = !projeto.falas.length;
    $('lados').hidden = $('saidas-video').hidden = !projeto.depois;
    $('trocar-vozes').hidden = !ocupado && !projeto.falas.length;
    $('trocar-vozes').classList.toggle('gerando', ocupado);
    $('trocar-texto').textContent = ocupado ? 'Parar' : projeto.depois ? 'Trocar de novo' : 'Trocar as vozes';
  }

  // ── Troca ──
  function falar(voz, texto, velocidade, avisar) {
    const chave = `${voz}|${texto}|${velocidade.toFixed(2)}`;
    if (prontas.has(chave)) return prontas.get(chave);
    return new Promise((ok, falha) => {
      let resposta;
      motor.pedir([{ fala: paraFala(texto) }], { a: voz, b: null, mistura: 0 }, velocidade, (m) => {
        if (m.tipo === 'baixando') avisar(m);
        else if (m.tipo === 'frase') resposta = { audio: m.audio, taxa: m.taxa };
        else if (m.tipo === 'erro') falha(erro(`A voz ${acharVoz(voz).nome} não abriu. Escolha outra ou tente de novo.`, m.mensagem));
        else if (m.tipo === 'fim') {
          prontas.set(chave, resposta);
          ok(resposta);
        }
      });
    });
  }

  function trocar() {
    if (!antesDeGerar()) return;
    const meu = projeto;
    meu.falas = meu.falas.filter((f) => /[\p{L}\p{N}]/u.test(f.texto));
    if (!meu.falas.length) return desenhar();
    video.pause();
    trabalhar(async (ate, limpar) => {
      limpar.push(motor.parar);
      const { falas, duracao, pessoas } = meu;
      const vozes = [];
      // Agrupa por voz, para trocar de motor o mínimo possível
      const ordem = falas.map((_, i) => i).sort((a, b) => pessoas[falas[a].pessoa].voz.localeCompare(pessoas[falas[b].pessoa].voz) || a - b);
      for (const [n, i] of ordem.entries()) {
        const f = falas[i];
        const { voz } = pessoas[f.pessoa];
        const texto = f.texto.trim();
        const avisar = (m) => {
          situacao(`Baixando ${acharVoz(voz).nome}: ${mb(m.feito)} de ${mb(m.total)} MB. É só na primeira vez.`);
          progresso(m.feito / m.total);
        };
        situacao(`Gravando a fala ${n + 1} de ${falas.length}`);
        progresso(n / falas.length);
        const seg = (r) => r.audio.length / r.taxa;
        let r = await ate(falar(voz, texto, 1, avisar));
        const livre = espaco(falas, i, duracao);
        const v = velocidadeIdeal(seg(r), f.fim - f.inicio, livre);
        if (Math.abs(v - 1) > 0.06) r = await ate(falar(voz, texto, v, avisar));
        vozes[i] = r;
      }
      progresso(1);
      situacao('Montando o vídeo…');
      const tempos = posicionar(falas, vozes.map((r) => r.audio.length / r.taxa), duracao);
      tempos.forEach((t, i) => (falas[i].longa = t.longa));
      const som = await ate(
        misturar(meu.som, vozes.map((r, i) => ({ ...r, inicio: tempos[i].inicio })), [...falas, ...tempos].sort((a, b) => a.inicio - b.inicio), duracao, $('fundo').value === 'manter'),
      );
      const novo = await ate(trocarSom(meu.arquivo, som)).catch((e) => {
        throw e instanceof Parado ? e : erro('Não consegui montar este formato de vídeo. Exporte em MP4 e tente de novo.', e);
      });
      if (meu.depois) URL.revokeObjectURL(meu.depois);
      Object.assign(meu, { novo, tempos, depois: URL.createObjectURL(novo) });
      video.currentTime = 0;
      mostrarLado('depois');
      video.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      situacao(tempos.some((t) => t.longa) ? 'Pronto. Alguma fala ficou comprida: veja o aviso nela.' : 'Pronto. Toque no vídeo para conferir.');
    });
  }
  $('trocar-vozes').onclick = () => (trabalho ? trabalho.cancelar() : trocar());
  $('fundo').onchange = mudou;

  // ── Saídas ──
  const nome = (ext) => `${projeto.arquivo.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'video'}-voz-nova.${ext}`;
  $('baixar-video').onclick = () => baixar(projeto.novo, nome('mp4'));
  $('legenda-video').onclick = () => baixar(paraSrt(projeto.tempos), nome('srt'));
  $('enviar-video').hidden = !navigator.canShare?.({ files: [new File([''], 'a.mp4', { type: 'video/mp4' })] });
  $('enviar-video').onclick = () =>
    navigator.share({ files: [new File([projeto.novo], nome('mp4'), { type: 'video/mp4' })] }).catch((e) => {
      if (e.name !== 'AbortError') situacao('Não foi possível enviar. Baixe o vídeo.');
    });

  return {
    abrir,
    ocupado: () => !!trabalho,
    emUso: () => !!projeto,
    pausar: () => video.pause(),
    vozDaPessoa: () => projeto?.pessoas[selecionada]?.voz ?? null,
    escolherVoz(id) {
      if (trabalho || !projeto?.pessoas[selecionada]) return;
      projeto.pessoas[selecionada].voz = id;
      mudou();
      desenhar();
    },
  };
}
