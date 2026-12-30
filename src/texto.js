// Prepara o texto para ser falado em português do Brasil.
// Mesmas regras de backend/utils/texto_ptbr.py da edição para computador.

const L = '\\p{L}\\p{N}_';
/** RegExp com \w e \b que entendem letras acentuadas. */
function rx(fonte, flags = '') {
  const f = fonte
    .replace(/\[(\^?)([^\]]*)\]/g, (_, n, dentro) => `[${n}${dentro.replaceAll('\\w', L)}]`)
    .replaceAll('\\w', `[${L}]`)
    .replaceAll('\\b', `(?:(?<![${L}])(?=[${L}])|(?<=[${L}])(?![${L}]))`);
  return new RegExp(f, `gu${flags}`);
}

const lista = (s) => s.split(' ');
const UNIDADES = lista('zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove');
const DEZENAS = lista('_ _ vinte trinta quarenta cinquenta sessenta setenta oitenta noventa');
const CENTENAS = lista('_ cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos');
const ESCALAS = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões'], ['trilhão', 'trilhões']];
const LIMITE = 1e15;
const ORD_UN = lista('_ primeiro segundo terceiro quarto quinto sexto sétimo oitavo nono');
const ORD_DEZ = lista('_ décimo vigésimo trigésimo quadragésimo quinquagésimo sexagésimo septuagésimo octogésimo nonagésimo');
const ORD_CEN = lista('_ centésimo ducentésimo trecentésimo quadringentésimo quingentésimo sexcentésimo septingentésimo octingentésimo nongentésimo');
const MESES = lista('_ janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro');

const FEMININAS =
  'su[ií]tes?|vagas?|salas?|casas?|varandas?|sacadas?|cozinhas?|unidades?|torres?|piscinas?|' +
  'churrasqueiras?|garagens?|garagem|lojas?|chaves?|quadras?|ruas?|parcelas?|vezes|vez|' +
  'horas?|semanas?|noites?|manhãs?|tardes?|pessoas?|mulheres|mulher|crianças?|famílias?|' +
  'fotos?|imagens|imagem|cenas?|páginas?|músicas?|vozes|voz|palavras?|perguntas?|respostas?|' +
  'dicas?|coisas?|opções|opção|visitas?|propostas?|empresas?|marcas?|peças?|caixas?|' +
  'toneladas?|estrelas?|aulas?|partes?|etapas?|cidades?|entradas?|camas?|portas?|janelas?';

const MEDIDAS = {
  'km/h': ['quilômetro por hora', 'quilômetros por hora'],
  'km²': ['quilômetro quadrado', 'quilômetros quadrados'],
  km2: ['quilômetro quadrado', 'quilômetros quadrados'],
  'm²': ['metro quadrado', 'metros quadrados'],
  m2: ['metro quadrado', 'metros quadrados'],
  'm³': ['metro cúbico', 'metros cúbicos'],
  m3: ['metro cúbico', 'metros cúbicos'],
  '°C': ['grau', 'graus'],
  ºC: ['grau', 'graus'],
  km: ['quilômetro', 'quilômetros'],
  cm: ['centímetro', 'centímetros'],
  mm: ['milímetro', 'milímetros'],
  kg: ['quilo', 'quilos'],
  mg: ['miligrama', 'miligramas'],
  ml: ['mililitro', 'mililitros'],
  GB: ['gigabyte', 'gigabytes'],
  MB: ['megabyte', 'megabytes'],
  min: ['minuto', 'minutos'],
  ha: ['hectare', 'hectares'],
  m: ['metro', 'metros'],
  g: ['grama', 'gramas'],
  L: ['litro', 'litros'],
};

const NUM = '(?:\\d{1,3}(?:\\.\\d{3})+|\\d+)(?:,\\d+)?';
const ANTES = '(?<![\\w.,/])';
const DEPOIS = '(?![\\w/]|[.,]\\d)';

function ate999(n, fem) {
  if (n === 100) return 'cem';
  const partes = [];
  if (n >= 100) {
    let c = CENTENAS[Math.floor(n / 100)];
    if (fem && n >= 200) c = `${c.slice(0, -2)}as`;
    partes.push(c);
    n %= 100;
  }
  if (n >= 20) {
    partes.push(DEZENAS[Math.floor(n / 10)]);
    n %= 10;
  }
  if (n) partes.push(fem && n === 1 ? 'uma' : fem && n === 2 ? 'duas' : UNIDADES[n]);
  return partes.join(' e ');
}

export function numeroPorExtenso(n, fem = false) {
  if (n === 0) return 'zero';
  if (n >= LIMITE) return digitos(BigInt(n).toString());
  const grupos = [];
  for (let escala = 0; n; escala++) {
    const valor = n % 1000;
    n = Math.floor(n / 1000);
    if (!valor) continue;
    let t = escala === 1 && valor === 1 ? 'mil' : ate999(valor, fem && escala < 2);
    if (escala && t !== 'mil') t += ` ${ESCALAS[escala][valor === 1 ? 0 : 1]}`;
    grupos.unshift([valor, t]);
  }
  return grupos.reduce((s, [valor, t], i) => {
    if (!i) return t;
    const e = i === grupos.length - 1 && (valor < 100 || valor % 100 === 0);
    return `${s}${e ? ' e ' : ' '}${t}`;
  }, '');
}

function ordinal(n, fem) {
  if (n < 1 || n > 999) return numeroPorExtenso(n, fem);
  return [[ORD_CEN, Math.floor(n / 100)], [ORD_DEZ, Math.floor(n / 10) % 10], [ORD_UN, n % 10]]
    .filter(([, d]) => d)
    .map(([tab, d]) => tab[d].slice(0, -1) + (fem ? 'a' : 'o'))
    .join(' ');
}

const digitos = (t, meia = false) =>
  [...t].filter((d) => /\d/.test(d)).map((d) => (meia && d === '6' ? 'meia' : UNIDADES[+d])).join(' ');

function separa(numero) {
  const [i, d = ''] = numero.split(',');
  return [Number(i.replaceAll('.', '')), d];
}

function lerNumero(numero, fem = false) {
  const it = numero.split(',')[0];
  if (it.length > 1 && it[0] === '0' && !numero.includes(',')) return digitos(it);
  const [i, d] = separa(numero);
  return d ? `${numeroPorExtenso(i)} vírgula ${lerDecimal(d)}` : numeroPorExtenso(i, fem);
}

function lerDecimal(d) {
  if (d.length > 2) return digitos(d);
  const resto = d.replace(/^0+/, '');
  const partes = Array(d.length - resto.length).fill('zero');
  if (resto) partes.push(numeroPorExtenso(+resto));
  return partes.join(' ');
}

const MOEDAS = { R$: ['real', 'reais'], US$: ['dólar', 'dólares'], '€': ['euro', 'euros'] };
const MULT = {
  mil: ['mil', 'mil'], k: ['mil', 'mil'],
  mi: ['milhão', 'milhões'], milhão: ['milhão', 'milhões'], milhões: ['milhão', 'milhões'],
  bi: ['bilhão', 'bilhões'], bilhão: ['bilhão', 'bilhões'], bilhões: ['bilhão', 'bilhões'],
};

function dinheiro(_, moeda, numero, mult) {
  const [singular, plural] = MOEDAS[moeda.toUpperCase()];
  if (/^\d+\.\d{2}$/.test(numero)) numero = numero.replace('.', ',');
  const [i, d] = separa(numero);
  if (mult) {
    const nome = MULT[mult.toLowerCase()][i < 2 ? 0 : 1];
    const lido = nome === 'mil' && i === 1 && !d ? '' : `${lerNumero(numero)} `;
    return `${lido}${nome} ${nome === 'mil' ? '' : 'de '}${plural}`;
  }
  const cent = d ? +`${d}00`.slice(0, 2) : 0;
  const partes = [];
  if (i || !cent) partes.push(`${numeroPorExtenso(i)} ${i >= 1e6 && i % 1e6 === 0 ? 'de ' : ''}${i === 1 ? singular : plural}`);
  if (cent) partes.push(`${numeroPorExtenso(cent)} ${cent === 1 ? 'centavo' : 'centavos'}`);
  return partes.join(' e ');
}

function diaMes(dia, mes) {
  if (dia < 1 || dia > 31 || mes < 1 || mes > 12) return null;
  return `${dia === 1 ? 'primeiro' : numeroPorExtenso(dia)} de ${MESES[mes]}`;
}

const POR = { 'm²': 'metro quadrado', m2: 'metro quadrado', h: 'hora' };
const escapar = (s) => s.replace(/[/]/g, '\\/');

const REGRAS = [
  ['\\bAv\\.', 'Avenida'],
  ['\\bav\\.', 'avenida'],
  ['\\bR\\.(?=\\s+(?:d[aeo]s?\\s+)?[A-ZÀ-Ý])', 'Rua'],
  ['\\bAl\\.(?=\\s+[A-ZÀ-Ý])', 'Alameda'],
  ['\\bP(?:ç|c)a\\.', 'Praça'],
  ['\\bJd\\.', 'Jardim'],
  ['\\bVl\\.', 'Vila'],
  ['\\bDra\\.', 'Doutora'],
  ['\\bDr\\.', 'Doutor'],
  ['\\bSra\\.', 'Senhora'],
  ['\\bSr\\.', 'Senhor'],
  ['\\bProfa\\.', 'Professora'],
  ['\\bProf\\.', 'Professor'],
  ['\\b[Aa]pto\\b\\.?|\\b[Aa]pt\\.', 'apartamento'],
  ['\\b[Cc]ond\\.', 'condomínio'],
  ['\\b[Ee]d\\.(?=\\s+[A-ZÀ-Ý])', 'edifício'],
  ['\\b[Tt]el\\.', 'telefone'],
  ['\\bdorms\\b\\.?', 'dormitórios'],
  ['\\bdorm\\b\\.?', 'dormitório'],
  ['\\b[Nn]\\.?[º°](?=\\s*\\d)\\s*', 'número '],
  ['(?<!\\S)c\\/\\s*(?=\\w)', 'com '],
  ['(?<!\\S)p\\/\\s*(?=\\w)', 'para '],
  ['(?<!\\S)s\\/\\s*(?=\\w)', 'sem '],
  // CPF, CNPJ, CEP e telefone, número a número
  ['(?<![\\w.])(?:\\d{3}\\.\\d{3}\\.\\d{3}-\\d{2}|\\d{2}\\.\\d{3}\\.\\d{3}\\/\\d{4}-\\d{2})(?!\\w)', grupos],
  ['(?<![\\w.\\-])(\\d{5})-(\\d{3})(?![\\w\\-])', grupos],
  ['(?<![\\w\\-])(?:\\+?55\\s*)?(?:\\((\\d{2})\\)\\s*)?(9?\\d{4})-(\\d{4})(?![\\w\\-])', (_, ddd, a, b) =>
    !ddd && /^(?:19|20)\d\d$/.test(a) && /^(?:19|20)/.test(b)
      ? `${lerNumero(a)} a ${lerNumero(b)}`
      : [ddd, a, b].filter(Boolean).map((p) => digitos(p, true)).join(', ')],
  ['(?<![\\d\\/])(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4}|\\d{2})(?![\\d\\/])', (tudo, d, m, a) => {
    const lido = diaMes(+d, +m);
    return lido ? `${lido} de ${numeroPorExtenso(+a + (a.length === 2 ? 2000 : 0))}` : tudo;
  }],
  ['\\b(dia|em|até|desde|de|a)(\\s+)(\\d{2})\\/(\\d{2})(?![\\d\\/])', (tudo, p, e, d, m) => {
    const lido = diaMes(+d, +m);
    return lido ? p + e + lido : tudo;
  }, 'i'],
  ['(?<=\\d)\\s*–\\s*(?=\\d)', ' a '],
  [`(?<!\\w)(US\\$|R\\$|€)\\s*(\\d+\\.\\d{2}(?![\\d.,])|${NUM})(?:\\s*(milhões|milhão|bilhões|bilhão|mil|mi|bi|k)(?!\\w))?`, dinheiro, 'i'],
  ['(?<!\\S)[\\-−](?=\\d)', 'menos '],
  [`${ANTES}(${NUM})\\s*[xX×]\\s*(?=\\d)`, (_, n) => `${lerNumero(n)} por `],
  ['(?<![\\w:.,])([01]?\\d|2[0-4])(?:h([0-5]\\d)?(?:min)?|:([0-5]\\d)h?)(?![\\w:])', (_, h, m1, m2) => {
    const m = +(m1 || m2 || 0);
    return `${numeroPorExtenso(+h, true)} ${m ? `e ${numeroPorExtenso(m)}` : +h < 2 ? 'hora' : 'horas'}`;
  }],
  [`${ANTES}(${NUM})\\s*(${Object.keys(MEDIDAS).map(escapar).join('|')})(?![\\w²³])`, (_, n, u) =>
    `${lerNumero(n)} ${MEDIDAS[u][separa(n)[0] < 2 ? 0 : 1]}`],
  [`${ANTES}(${NUM})\\s*%`, (_, n) => `${lerNumero(n)} por cento`],
  ['(?<![\\w.,])(\\d{1,3})\\.?([ºª°])(?!\\w)', (_, n, g) => ordinal(+n, g === 'ª')],
  [`${ANTES}(\\d+)x(?!\\w)`, (_, n) => `${lerNumero(n, true)} ${n === '1' ? 'vez' : 'vezes'}`],
  [`${ANTES}(${NUM})(?=\\s+(?:${FEMININAS})\\b)`, (_, n) => lerNumero(n, true), 'i'],
  [`${ANTES}(\\d+)\\.(\\d{1,2})(?![\\w.,\\/]*\\d)(?!\\w)`, (_, i, d) => `${numeroPorExtenso(+i)} ponto ${lerDecimal(d)}`],
  ['(?<=\\w)\\s*\\/\\s*(m²|m2|mês|ano|dia|hora|h|noite|semana|pessoa)(?!\\w)', (_, u) => ` por ${POR[u] ?? u}`],
  [`${ANTES}(${NUM})${DEPOIS}`, (_, n) => lerNumero(n)],
  ['(?<!\\w)m[²2](?!\\w)', 'metro quadrado'],
].map(([f, troca, flags]) => [rx(f, flags), troca]);

function grupos(tudo) {
  return tudo.match(/\d+/g).map((g) => digitos(g)).join(', ');
}

export function prepararParaFala(texto) {
  return texto
    .split(/(https?:\/\/\S+|www\.\S+|\S+@\S+)/)
    .map((p, i) => (i % 2 ? p : REGRAS.reduce((t, [re, troca]) => t.replace(re, troca), p)))
    .join('');
}

// ── Divisão em frases ────────────────────────────────────────────────
const ABREV = new Set(
  'av r al pça pca jd vl dr dra sr sra prof profa apto apt cond ed tel dorm dorms ltda cia n nº pág art obs ex etc'.split(' '),
);
const MAX_FRASE = 200;

/** [{ texto, pausa }], com pausa em segundos depois de cada trecho. */
export function dividirEmFrases(texto) {
  const saida = [];
  for (const linha of texto.replace(/\r/g, '').split(/\n+/)) {
    const frases = [];
    let inicio = 0;
    for (const m of linha.matchAll(/[.!?…]+["”»)]*(?=\s)/g)) {
      const antes = linha.slice(inicio, m.index);
      const palavra = antes.match(/[\p{L}º]+$/u)?.[0].toLowerCase();
      if (m[0] === '.' && palavra && ABREV.has(palavra) && !(palavra === 'etc' && /^\.\s+\p{Lu}/u.test(linha.slice(m.index)))) continue;
      frases.push(linha.slice(inicio, m.index + m[0].length));
      inicio = m.index + m[0].length;
    }
    frases.push(linha.slice(inicio));
    const trechos = frases.map((f) => f.trim()).filter((f) => /[\p{L}\p{N}]/u.test(f)).flatMap(cortarLonga);
    if (trechos.length) trechos.at(-1).pausa = 0.55;
    saida.push(...trechos);
  }
  return saida;
}

function cortarLonga(frase) {
  const partes = [];
  let resto = frase;
  while (resto.length > MAX_FRASE) {
    const janela = resto.slice(0, MAX_FRASE);
    const virgula = Math.max(...[', ', '; ', ': ', ' – ', ' — '].map((s) => janela.lastIndexOf(s)));
    let corte = virgula > 60 ? virgula + 1 : janela.lastIndexOf(' ');
    if (corte <= 0) corte = MAX_FRASE;
    partes.push({ texto: resto.slice(0, corte).trim(), pausa: 0.1 });
    resto = resto.slice(corte).trim();
  }
  if (resto) partes.push({ texto: resto, pausa: 0.28 });
  return partes;
}

/** Troca palavras pela pronúncia que a pessoa ensinou: [{ de, para }]. */
export function aplicarPronuncias(texto, lista) {
  return lista.reduce((t, { de, para }) => {
    const seguro = de.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    return t.replace(new RegExp(`(?<![${L}])${seguro}(?![${L}])`, 'giu'), () => para);
  }, texto);
}
