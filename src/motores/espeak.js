export const abrirEspeak = (base) =>
  import(/* @vite-ignore */ new URL('espeak/espeak-pt.js', base).href).then((m) =>
    m.default({ locateFile: (f) => new URL(`espeak/${f}`, base).href }),
  );
