/* Zelfstandige life-export. Herbouw templates met node tools/build-life-export.mjs. */
const lifeExportScriptUrl = document.currentScript?.src || document.baseURI;
const lifeTemplatePromises = new Map();

async function createLifeHtml(kind, snapshot) {
  if (!window.CompressionStream || !window.DecompressionStream) {
    throw new Error('Gebruik een recente Edge, Chrome of Firefox. / Utilisez une version récente d’Edge, Chrome ou Firefox.');
  }
  if (!lifeTemplatePromises.has(kind)) {
    lifeTemplatePromises.set(kind, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(`libs/${kind}-html-template.js?v=20261215`, lifeExportScriptUrl).href;
      script.onload = () => window.LIFE_HTML_TEMPLATES?.[kind]
        ? resolve(window.LIFE_HTML_TEMPLATES[kind]) : reject(new Error('HTML-template ontbreekt.'));
      script.onerror = () => reject(new Error('HTML-template kon niet worden geladen.'));
      document.head.appendChild(script);
    }).catch(error => { lifeTemplatePromises.delete(kind); throw error; }));
  }
  const decode = encoded => new Response(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  const template = await decode(await lifeTemplatePromises.get(kind));
  const json = JSON.stringify(snapshot).replace(/</g, '\\u003c');
  const html = template.replace('<!--life-snapshot-->', () => `<script type="application/json" id="lifeSnapshot">${json}</script>`);
  const bytes = new Uint8Array(await new Response(new Blob([html]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return `<!doctype html><html lang="${snapshot.lang === 'fr' ? 'fr' : 'nl'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dashboard life</title><body><p id="loading">Dashboard laden… / Chargement du tableau de bord…</p><script>
  (async()=>{try{const b=Uint8Array.from(atob('${btoa(binary)}'),c=>c.charCodeAt(0));const h=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();document.open();document.write(h);document.close();}catch(e){document.getElementById('loading').textContent='Open dit bestand in een recente Edge, Chrome of Firefox. / Ouvrez ce fichier dans une version récente d’Edge, Chrome ou Firefox. '+e.message;}})();
  <\/script></body></html>`;
}

// Invalidate outstanding exports when a live report is replaced or abandoned.
let lifeReportGeneration = 0;
function watchLifeSession(clearReport) {
  if (window.LIFE_STANDALONE) return;
  window.addEventListener('pagehide', clearReport);
  window.addEventListener('pageshow', event => {
    if (event.persisted) clearReport();
  });
}

async function saveLifeHtml(kind, snapshot, button, filename) {
  button.disabled = true;
  const generation = lifeReportGeneration;
  const label = button.innerHTML;
  button.textContent = snapshot.lang === 'fr' ? 'Création HTML…' : 'HTML maken…';
  try {
    const html = await createLifeHtml(kind, snapshot);
    if (generation !== lifeReportGeneration) return;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.html';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  } catch (error) {
    if (generation !== lifeReportGeneration) return;
    alert((snapshot.lang === 'fr' ? 'Échec de l’export HTML : ' : 'HTML-export mislukt: ') + error.message);
  } finally {
    button.disabled = false;
    button.innerHTML = label;
  }
}
