// Baixa arquivos grandes com progresso e guarda no aparelho.
const CACHE = 'modelos-timbre';

export async function baixarTudo(urls, avisar) {
  const cache = await caches.open(CACHE).catch(() => null);
  const feito = urls.map(() => 0);
  const total = urls.map(() => 0);
  const saida = [];
  // Descobre os tamanhos antes, para a barra não voltar atrás
  const respostas = await Promise.all(
    urls.map(async (u) => {
      const guardado = await cache?.match(u);
      if (guardado) return { guardado };
      const r = await fetch(u);
      if (!r.ok) throw new Error(`Download falhou (${r.status}): ${u}`);
      return { r };
    }),
  );
  respostas.forEach(({ r }, i) => {
    if (r) total[i] = Number(r.headers.get('content-length')) || 0;
  });
  const soma = (l) => l.reduce((a, b) => a + b, 0);
  for (const [i, { guardado, r }] of respostas.entries()) {
    if (guardado) {
      saida.push(await guardado.arrayBuffer());
      continue;
    }
    const partes = [];
    let ultimo = 0;
    const leitor = r.body.getReader();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value);
      feito[i] += value.length;
      if (Date.now() - ultimo > 150) {
        ultimo = Date.now();
        avisar(soma(feito), Math.max(soma(total), soma(feito)));
      }
    }
    const blob = new Blob(partes);
    await cache?.put(urls[i], new Response(blob)).catch(() => {});
    saida.push(await blob.arrayBuffer());
  }
  return saida;
}
