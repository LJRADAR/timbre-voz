// Conversa com o motor de voz. Um motor por vez, para caber na memória do celular.
import { motorDe } from './vozes.js';

const ehIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export { ehIOS };
export const threads = () => (self.crossOriginIsolated && !ehIOS ? Math.min(4, navigator.hardwareConcurrency || 1) : 1);

let motor = null; // { nome, worker }
let pedido = null; // { id, ouvir }
let proximoId = 1;

export function desligar() {
  motor?.worker.terminate();
  motor = null;
  pedido = null;
}
export function parar() {
  motor?.worker.postMessage({ tipo: 'parar' });
  pedido = null;
}
function entregar(m) {
  if (!pedido || m.id !== pedido.id) return;
  const { ouvir } = pedido;
  if (m.tipo === 'erro') {
    console.error(m.mensagem);
    desligar();
  } else if (m.tipo === 'fim') pedido = null;
  ouvir(m);
}
/** frases: [{ fala }]; voz: { a, b, mistura }; ouvir recebe baixando, pronto, frase, fim e erro. */
export function pedir(frases, voz, velocidade, ouvir) {
  const nome = motorDe(voz.a);
  if (motor?.nome !== nome) {
    desligar();
    const worker = new Worker(new URL('./motor.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => entregar(data);
    worker.onerror = (e) => entregar({ tipo: 'erro', id: pedido?.id, mensagem: e.message || 'O motor de voz não abriu.' });
    motor = { nome, worker };
  }
  pedido = { id: proximoId++, ouvir };
  motor.worker.postMessage({
    tipo: 'gerar',
    id: pedido.id,
    motor: nome,
    base: new URL('./', document.baseURI).href,
    frases,
    voz,
    velocidade,
    threads: threads(),
  });
}
