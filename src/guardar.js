// Gravações no IndexedDB do aparelho.
let banco;
function abrir() {
  banco ??= new Promise((ok, falha) => {
    const r = indexedDB.open('timbre', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('gravacoes', { keyPath: 'id', autoIncrement: true });
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  return banco;
}
async function usar(modo, fn) {
  const loja = (await abrir()).transaction('gravacoes', modo).objectStore('gravacoes');
  return new Promise((ok, falha) => {
    const r = fn(loja);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
}
export const guardar = (g) => usar('readwrite', (l) => l.add(g));
export const apagar = (id) => usar('readwrite', (l) => l.delete(id));
export const listar = async () => (await usar('readonly', (l) => l.getAll())).reverse();
