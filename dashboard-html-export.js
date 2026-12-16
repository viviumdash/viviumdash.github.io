/* Zelfstandige HTML: geen fetch nodig, zodat export ook vanuit file:// werkt.
 * Herbouw de ingepakte template na dashboardwijzigingen:
 * node tools/build-nonlife-export.mjs
 */
const nonlifeExportScriptUrl = document.currentScript?.src || document.baseURI;
let nonlifeTemplatePromise;

function loadNonlifeTemplate() {
  if (window.NONLIFE_HTML_TEMPLATE_GZIP) return Promise.resolve(window.NONLIFE_HTML_TEMPLATE_GZIP);
  if (!nonlifeTemplatePromise) {
    nonlifeTemplatePromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('libs/nonlife-html-template.js?v=20261215-privacy', nonlifeExportScriptUrl).href;
      script.onload = () => window.NONLIFE_HTML_TEMPLATE_GZIP
        ? resolve(window.NONLIFE_HTML_TEMPLATE_GZIP) : reject(new Error('HTML-template ontbreekt.'));
      script.onerror = () => reject(new Error('HTML-template kon niet worden geladen.'));
      document.head.appendChild(script);
    }).catch(error => { nonlifeTemplatePromise = null; throw error; });
  }
  return nonlifeTemplatePromise;
}

async function decodeNonlifeTemplate(encoded) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

function captureNonlifeSnapshot() {
  const headers = Object.values(cols);
  const pack = rows => rows.map(row => headers.map(header => row[header] ?? ''));
  const expansion = new Map(pendingCategoryExpansion);
  document.querySelectorAll('.section[id]').forEach(section => {
    const saved = captureCategoryExpansionState(section);
    if (saved.length) expansion.set(section.id, saved);
  });
  return {
    headers, rows: pack(lastData), brokerInfo,
    sources: reportSources.map(source => ({
      name: source.name, broker: source.broker,
      rows: source.data === lastData ? null : pack(source.data)
    })),
    fileName: $('fileName')?.textContent || '',
    lang: currentLang, tab: activeTabId(), viewMode, previousYearsMode,
    summaryBarOrientation, view360AnalysisMode, drillMode, showCappedSpKpis,
    cappedSpKpiKeys: [...cappedSpKpiKeys], kpiOverviewVisibility,
    hiddenCategoryTypes: [...hiddenCategoryTypes].map(([key, values]) => [key, [...values]]),
    expansion: [...expansion], view360OpenSubcategories: [...view360OpenSubcategories],
    view360ClosedBlocks: [...view360ClosedBlocks],
    customers: typeof customerReportSnapshot === 'undefined' ? null : customerReportSnapshot
  };
}

async function createNonlifeHtml(snapshot) {
  if (!window.CompressionStream || !window.DecompressionStream) {
    throw new Error(multiText('Gebruik een recente versie van Edge, Chrome of Firefox voor HTML-export.', 'Utilisez une version récente d’Edge, Chrome ou Firefox pour l’export HTML.'));
  }
  const template = await decodeNonlifeTemplate(await loadNonlifeTemplate());
  // Escape '<' so source filenames and client names cannot close the JSON script.
  const json = JSON.stringify(snapshot, (_key, value) => value instanceof Set ? { nonlifeSet: [...value] } : value instanceof Map ? { nonlifeMap: [...value] } : value).replace(/</g, '\\u003c');
  const html = template.replace('<!--nonlife-snapshot-->', () => `<script type="application/json" id="nonlifeSnapshot">${json}</script>`);
  const zipped = await new Response(new Blob([html]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const bytes = new Uint8Array(zipped);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const encoded = btoa(binary);
  const title = esc(brokerDisplayName() || 'Dashboard kerncijfers non-life');
  // A small offline loader expands the entire dashboard in memory. All runtime
  // assets, including fonts and PNG export, are inside the compressed payload.
  return `<!doctype html><html lang="${snapshot.lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body><p id="loading">Dashboard laden… / Chargement du tableau de bord…</p><script>
(async()=>{try{if(!window.DecompressionStream)throw Error('Open dit bestand in een recente Edge, Chrome of Firefox. / Ouvrez ce fichier dans une version récente d’Edge, Chrome ou Firefox.');const b=Uint8Array.from(atob('${encoded}'),c=>c.charCodeAt(0));const h=await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text();document.open();document.write(h);document.close();}catch(e){document.getElementById('loading').textContent=e.message;}})();
<\/script></body></html>`;
}

async function exportNonlifeHtml() {
  if (!lastData?.length) return;
  const button = $('exportHtmlBtn');
  button.disabled = true;
  button.textContent = multiText('HTML maken…', 'Création HTML…');
  try {
    // Capture before asynchronous asset loading, even if the user changes tabs.
    const generation = pdfImportGeneration;
    const snapshot = captureNonlifeSnapshot();
    const html = await createNonlifeHtml(snapshot);
    if (generation !== pdfImportGeneration) return;
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `Kerncijfers_nonlife_${makeSafeFilePart(snapshot.brokerInfo.name || snapshot.brokerInfo.number || 'dashboard')}_${makeSafeFilePart(dashboardCurrentPeriod)}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    alert(multiText('HTML-export mislukt: ', 'Échec de l’export HTML : ') + error.message);
  } finally {
    button.disabled = false;
    button.textContent = multiText('Exporteer HTML', 'Exporter HTML');
  }
}

function restoreNonlifeSnapshot(snapshot) {
  const unpack = rows => rows.map(cells => ({
    ...Object.fromEntries(snapshot.headers.map((header, i) => [header, cells[i]])), _cells: cells.slice()
  }));
  lastData = unpack(snapshot.rows);
  brokerInfo = snapshot.brokerInfo;
  reportSources = snapshot.sources.map(source => ({
    name: source.name, broker: source.broker, data: source.rows ? unpack(source.rows) : lastData
  }));
  // Retain the CSV implementation; the standalone viewer does not need its data copy.
  csvResult = '';
  viewMode = snapshot.viewMode;
  previousYearsMode = snapshot.previousYearsMode;
  summaryBarOrientation = snapshot.summaryBarOrientation;
  view360AnalysisMode = snapshot.view360AnalysisMode;
  drillMode = snapshot.drillMode;
  showCappedSpKpis = snapshot.showCappedSpKpis;
  cappedSpKpiKeys = new Set(snapshot.cappedSpKpiKeys);
  kpiOverviewVisibility = snapshot.kpiOverviewVisibility;
  snapshot.hiddenCategoryTypes.forEach(([key, values]) => hiddenCategoryTypes.set(key, new Set(values)));
  snapshot.expansion.forEach(([key, values]) => pendingCategoryExpansion.set(key, values));
  snapshot.view360OpenSubcategories.forEach(key => view360OpenSubcategories.add(key));
  snapshot.view360ClosedBlocks.forEach(key => view360ClosedBlocks.add(key));
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.tab === snapshot.tab));
  document.querySelectorAll('#dashboard .section').forEach(section => section.classList.toggle('active', section.id === snapshot.tab));
  document.querySelectorAll('.kpiOverviewCheck').forEach(input => { input.checked = !!kpiOverviewVisibility[input.dataset.kpiSection]; });
  $('fileName').textContent = snapshot.fileName;
  currentLang = snapshot.lang;
  $('languageSelect').value = currentLang;
  updateFormatters();
  updateStaticLanguage();
  build(lastData);
  setActiveTabColor(document.querySelector('.tab.active'));
  moveDashboardToolbarToActiveSection();
  setTopInfoCollapsed(true);
  // Remove import/whole-report export UI only after existing listeners and the
  // initial render have run. Per-block download/copy remains available.
  document.querySelectorAll('#multiImportPanel,#exportPdfWrap,#exportHtmlBtn,#topInfoToggleBtn').forEach(el => el.remove());
  document.querySelectorAll('input[type="file"]').forEach(el => el.remove());
  if (snapshot.customers) {
    customerReportSnapshot = snapshot.customers;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'customerSnapshotBtn';
    button.className = 'btn-csv';
    button.textContent = currentLang === 'fr' ? 'Top clients' : 'Top klanten';
    button.onclick = () => showCustomerReports(customerReportSnapshot.reports, currentLang === 'fr', customerReportSnapshot.limit, true);
    document.querySelector('.topCompactActions').prepend(button);
  }
  document.body.classList.add('standaloneReady');
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.NONLIFE_STANDALONE) {
    try {
      const snapshot = JSON.parse($('nonlifeSnapshot').textContent, (_key, value) => value?.nonlifeSet ? new Set(value.nonlifeSet) : value?.nonlifeMap ? new Map(value.nonlifeMap) : value);
      restoreNonlifeSnapshot(snapshot);
      $('nonlifeSnapshot').remove();
    } catch (error) {
      document.body.textContent = 'Dashboard kon niet worden geopend / Impossible d’ouvrir le tableau de bord : ' + error.message;
    }
  } else {
    $('exportHtmlBtn')?.addEventListener('click', exportNonlifeHtml);
  }
});
