'use strict';
/**
 * DD Agent upgrade panels: mode switch (token DD / wallet DD), the
 * watchlist panel (add / remove / run checks / what-changed table) and
 * the new-token radar panel. Loaded after app.js and reuses its globals
 * (renderMarkdown, renderCalls, escHtml, runQuery) so wallet memos render
 * with the same citation chips and Sources panel as token memos.
 *
 * Panel chrome follows the same language as the rest of the UI
 * (localStorage 'dd-agent-lang', shared with app.js).
 */

const P = {
  en: {
    walletPlaceholder: 'Wallet address, e.g. GJLK…',
    walletRun: 'Run wallet due diligence',
    walletGathering: 'Gathering wallet balances…',
    watchTitle: 'Watchlist — what changed since the last check',
    watchPlaceholder: 'Mint address to watch',
    add: 'Add',
    runChecks: 'Run checks',
    checking: 'Running checks (one pipeline run per token)…',
    remove: 'Remove',
    watchEmpty: 'Watchlist is empty — add a mint address above.',
    colToken: 'Token',
    colScore: 'Score',
    colTop10: 'Top-10',
    colMint: 'Mint',
    colFreeze: 'Freeze',
    colChanged: 'What changed',
    baseline: 'Baseline — first check',
    noChange: 'No change',
    prevRun: 'previous check',
    radarTitle: 'New-token radar — newest Solana pools, screened by the same rules',
    load: 'Load radar',
    refresh: 'Refresh',
    radarLoading: 'Screening the newest pools (up to 10 full pipeline runs)…',
    radarMeta: (fetchedAt, source, cached) =>
      `fetched ${fetchedAt} · source: ${source}${cached ? ' · cached (≤30 min)' : ''}`,
    fullDd: 'Full DD',
    failed: 'Request failed: ',
  },
  zh: {
    walletPlaceholder: '钱包地址，例如 GJLK…',
    walletRun: '开始钱包尽调',
    walletGathering: '正在获取钱包余额…',
    watchTitle: '自选监控 — 与上次检查相比有什么变化',
    watchPlaceholder: '要监控的合约地址',
    add: '添加',
    runChecks: '运行检查',
    checking: '正在运行检查（每个代币跑一遍完整管线）…',
    remove: '删除',
    watchEmpty: '自选列表为空——在上方添加合约地址。',
    colToken: '代币',
    colScore: '评分',
    colTop10: '前十占比',
    colMint: '铸币权限',
    colFreeze: '冻结权限',
    colChanged: '变化',
    baseline: '基线——首次检查',
    noChange: '无变化',
    prevRun: '上次检查',
    radarTitle: '新币雷达 — 最新 Solana 池子，用同一套规则筛查',
    load: '加载雷达',
    refresh: '刷新',
    radarLoading: '正在筛查最新池子（最多 10 次完整管线运行）…',
    radarMeta: (fetchedAt, source, cached) =>
      `获取于 ${fetchedAt} · 来源：${source}${cached ? ' · 缓存（≤30 分钟）' : ''}`,
    fullDd: '完整尽调',
    failed: '请求失败：',
  },
};

function panelLang() {
  try {
    return window.localStorage.getItem('dd-agent-lang') === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}
function pt() {
  return P[panelLang()];
}
function esc(s) {
  return typeof escHtml === 'function'
    ? escHtml(String(s))
    : String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const $ = (id) => document.getElementById(id);
const statusEl = $('dd-status');

// ------------------------------------------------------------ mode switch
const tokenForm = $('dd-form');
const walletForm = $('wallet-form');
const modeTokenBtn = $('mode-token');
const modeWalletBtn = $('mode-wallet');

function setMode(mode) {
  const wallet = mode === 'wallet';
  walletForm.hidden = !wallet;
  tokenForm.hidden = wallet;
  modeTokenBtn.classList.toggle('active', !wallet);
  modeWalletBtn.classList.toggle('active', wallet);
}
modeTokenBtn.addEventListener('click', () => setMode('token'));
modeWalletBtn.addEventListener('click', () => setMode('wallet'));

// ------------------------------------------------------------ wallet DD
walletForm.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const address = $('wallet-query').value.trim();
  if (!address) return;
  statusEl.textContent = pt().walletGathering;
  try {
    const res = await fetch('/api/wallet', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address, lang: panelLang() }),
    });
    const body = await res.json();
    if (!res.ok) {
      statusEl.textContent = `${pt().failed}${body.error || res.status}`;
      return;
    }
    const memoEl = $('dd-memo');
    memoEl.innerHTML = renderMarkdown(body.memo);
    renderCalls(body.calls || []);
    $('dd-chart-wrap').hidden = true;
    $('dd-main').hidden = false;
    statusEl.textContent = '';
    $('dd-main').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    statusEl.textContent = `${pt().failed}${err.message}`;
  }
});

// ------------------------------------------------------------ watchlist
const watchListEl = $('watch-list');
const watchResultsEl = $('watch-results');
const watchStatusEl = $('watch-status');

function fmtChanges(r) {
  const s = pt();
  if (r.error) return esc(r.error);
  if (!r.latest || !r.changes) return '—';
  if (r.changes.baseline) return `${s.baseline} · ${esc(r.latest.checkedAt)}`;
  const parts = [];
  if (r.changes.scoreDelta) {
    parts.push(`score ${r.changes.scoreDelta > 0 ? '+' : ''}${r.changes.scoreDelta}`);
  }
  if (r.changes.top10Delta) {
    parts.push(`top-10 ${r.changes.top10Delta > 0 ? '+' : ''}${r.changes.top10Delta.toFixed(1)}pp`);
  }
  if (r.changes.mintFlip) parts.push(`mint ${r.changes.mintFlip.from} → ${r.changes.mintFlip.to}`);
  if (r.changes.freezeFlip) parts.push(`freeze ${r.changes.freezeFlip.from} → ${r.changes.freezeFlip.to}`);
  const body = parts.length > 0 ? parts.map(esc).join(' · ') : s.noChange;
  return `${body} · ${s.prevRun} ${esc(r.previous ? r.previous.checkedAt : '')}`;
}

function renderWatchResults(results) {
  if (!Array.isArray(results) || results.length === 0) {
    watchResultsEl.innerHTML = '';
    return;
  }
  const s = pt();
  let html = '<table><thead><tr>' +
    `<th>${s.colToken}</th><th>${s.colScore}</th><th>${s.colTop10}</th>` +
    `<th>${s.colMint}</th><th>${s.colFreeze}</th><th>${s.colChanged}</th></tr></thead><tbody>`;
  for (const r of results) {
    const cur = r.latest || {};
    const label = r.entry && r.entry.symbol ? r.entry.symbol : '?';
    const addr = r.entry ? r.entry.address : '';
    html += '<tr>' +
      `<td>${esc(label)} <code>${esc((addr || '').slice(0, 8))}…</code></td>` +
      `<td>${cur.score ?? '—'}</td>` +
      `<td>${cur.top10Pct != null ? cur.top10Pct.toFixed(1) + '%' : '—'}</td>` +
      `<td>${esc(cur.mintAuthority ?? '—')}</td>` +
      `<td>${esc(cur.freezeAuthority ?? '—')}</td>` +
      `<td>${fmtChanges(r)}</td></tr>`;
  }
  watchResultsEl.innerHTML = html + '</tbody></table>';
}

function renderWatchEntries(entries) {
  watchListEl.innerHTML = '';
  if (!entries || entries.length === 0) {
    const li = document.createElement('li');
    li.textContent = pt().watchEmpty;
    watchListEl.appendChild(li);
    return;
  }
  for (const e of entries) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = e.address;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = pt().remove;
    btn.addEventListener('click', () => void watchMutate('remove', e.address));
    li.append(code, btn);
    watchListEl.appendChild(li);
  }
}

async function watchMutate(action, address) {
  try {
    const res = await fetch(`/api/watchlist/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ address }),
    });
    const body = await res.json();
    if (!res.ok) {
      watchStatusEl.textContent = `${pt().failed}${body.error || res.status}`;
      return;
    }
    renderWatchEntries(body.entries);
    renderWatchResults(body.lastResults);
    watchStatusEl.textContent = '';
  } catch (err) {
    watchStatusEl.textContent = `${pt().failed}${err.message}`;
  }
}

$('watch-add-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const address = $('watch-add-input').value.trim();
  if (!address) return;
  $('watch-add-input').value = '';
  await watchMutate('add', address);
});

$('watch-run-btn').addEventListener('click', async () => {
  watchStatusEl.textContent = pt().checking;
  try {
    const res = await fetch('/api/watchlist/run', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lang: panelLang() }),
    });
    const body = await res.json();
    if (!res.ok) {
      watchStatusEl.textContent = `${pt().failed}${body.error || res.status}`;
      return;
    }
    renderWatchResults(body.results);
    watchStatusEl.textContent = '';
  } catch (err) {
    watchStatusEl.textContent = `${pt().failed}${err.message}`;
  }
});

// ------------------------------------------------------------ radar
const radarResultsEl = $('radar-results');
const radarStatusEl = $('radar-status');
const radarMetaEl = $('radar-meta');

function renderRadar(body) {
  const s = pt();
  const r = body.result;
  const sourceLabel = r.sourceNote ? `${r.source} — ${r.sourceNote}` : r.source;
  radarMetaEl.textContent = s.radarMeta(r.fetchedAt, sourceLabel, body.cached);
  let html = '<table><thead><tr>' +
    `<th>${s.colToken}</th><th>${s.colScore}</th><th>${s.colTop10}</th>` +
    `<th>${s.colMint}</th><th>${s.colFreeze}</th><th></th></tr></thead><tbody>`;
  for (const row of r.rows) {
    html += '<tr>' +
      `<td>${esc(row.symbol || '?')} <code>${esc(row.address.slice(0, 8))}…</code></td>` +
      `<td>${row.score ?? '—'}</td>` +
      `<td>${row.top10Pct != null ? row.top10Pct.toFixed(1) + '%' : '—'}</td>` +
      `<td>${esc(row.mintAuthority ?? '—')}</td>` +
      `<td>${esc(row.freezeAuthority ?? '—')}</td>` +
      `<td><button type="button" data-dd="${esc(row.address)}">${s.fullDd}</button></td></tr>`;
  }
  radarResultsEl.innerHTML = html + '</tbody></table>';
  radarResultsEl.querySelectorAll('button[data-dd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const address = btn.getAttribute('data-dd');
      setMode('token');
      $('dd-query').value = address;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (typeof runQuery === 'function') void runQuery(address);
    });
  });
}

async function loadRadar(force) {
  radarStatusEl.textContent = pt().radarLoading;
  try {
    const res = await fetch(`/api/radar${force ? '?force=1' : ''}`);
    const body = await res.json();
    if (!res.ok) {
      radarStatusEl.textContent = `${pt().failed}${body.error || res.status}`;
      return;
    }
    renderRadar(body);
    radarStatusEl.textContent = '';
  } catch (err) {
    radarStatusEl.textContent = `${pt().failed}${err.message}`;
  }
}
$('radar-load-btn').addEventListener('click', () => void loadRadar(false));
$('radar-refresh-btn').addEventListener('click', () => void loadRadar(true));

// ------------------------------------------------------------ language sync
function applyPanelLang() {
  const s = pt();
  $('wallet-query').placeholder = s.walletPlaceholder;
  $('wallet-run').textContent = s.walletRun;
  $('watch-title').textContent = s.watchTitle;
  $('watch-add-input').placeholder = s.watchPlaceholder;
  $('watch-add-btn').textContent = s.add;
  $('watch-run-btn').textContent = s.runChecks;
  $('radar-title').textContent = s.radarTitle;
  $('radar-load-btn').textContent = s.load;
  $('radar-refresh-btn').textContent = s.refresh;
}
for (const id of ['lang-en', 'lang-zh']) {
  const btn = $(id);
  if (btn) btn.addEventListener('click', () => setTimeout(applyPanelLang, 0));
}
applyPanelLang();

// Initial watchlist state (entries + last check results, if any).
fetch('/api/watchlist')
  .then((res) => res.json())
  .then((body) => {
    renderWatchEntries(body.entries);
    renderWatchResults(body.lastResults);
  })
  .catch(() => {
    // server without watchlist support — leave the panel empty
  });
