'use strict';
/**
 * DD Agent — REPLAY build (GitHub Pages).
 *
 * This is the static twin of web/app.js + web/panels.js: the same memo
 * renderer, citation chips, SVG price chart and radar table, but every
 * byte of data comes from the recorded API responses in replay-data/
 * (real CoinGecko runs captured on 2026-12-09). There are no calls to
 * any live API — the only fetches are the static recording files
 * themselves. The full live version runs from this repo (see README).
 */

const mainEl = document.getElementById('dd-main');
const memoEl = document.getElementById('dd-memo');
const callListEl = document.getElementById('dd-call-list');
const chartWrapEl = document.getElementById('dd-chart-wrap');
const chartEl = document.getElementById('dd-chart');
const chartSourceEl = document.getElementById('dd-chart-source');
const chartTitleEl = document.getElementById('dd-chart-title');
const sourcesTitleEl = document.getElementById('dd-sources-title');
const taglineEl = document.getElementById('dd-tagline');
const footerNoteEl = document.getElementById('dd-footer-note');
const noticeEl = document.getElementById('replay-notice');
const pickerEl = document.getElementById('case-picker');
const caseDescEl = document.getElementById('case-desc');
const statusEl = document.getElementById('dd-status');
const radarViewEl = document.getElementById('radar-view');
const radarTitleEl = document.getElementById('radar-title');
const radarMetaEl = document.getElementById('radar-meta');
const radarResultsEl = document.getElementById('radar-results');
const langEnBtn = document.getElementById('lang-en');
const langZhBtn = document.getElementById('lang-zh');

const UI = {
  en: {
    title: 'DD Agent — Solana Token Due Diligence (Replay)',
    tagline:
      'Due diligence on any Solana token. Paste a mint address or a ticker — ' +
      'every figure in the memo cites the CoinGecko API call behind it.',
    notice:
      'Replay mode — recorded from live CoinGecko data on 2026-12-09. ' +
      'The full live version runs from this repo (see README).',
    sourcesTitle: 'Sources — the calls behind every figure',
    chartTitle: 'Price history (30d)',
    footer:
      'Data by CoinGecko API. The risk readout is DD Agent\'s own deterministic ' +
      'computation over that data (rules published in src/score.ts), ' +
      'not a CoinGecko field. Research tooling, not financial advice.',
    loading: 'Loading the recorded run…',
    loadFailed: 'Could not load the recording: ',
    recorded: 'Recorded',
    callsOk: 'calls OK',
    high: 'high',
    low: 'low',
    chartAgg: 'aggregated CoinGecko market_chart',
    chartPool: 'largest pool daily closes',
    overWindow: 'over the window',
    fetched: 'fetched',
    via: 'via',
    ok: 'OK',
    failed: 'FAILED',
    walletCase: 'Wallet DD',
    radarCase: 'New-token radar',
    radarTitle: 'New-token radar — newest Solana pools, screened by the same rules',
    radarMeta: (fetchedAt, source) => `recorded ${fetchedAt} · source: ${source}`,
    colToken: 'Token',
    colScore: 'Score',
    colTop10: 'Top-10',
    colMint: 'Mint',
    colFreeze: 'Freeze',
    fullDd: 'Full DD',
  },
  zh: {
    title: 'DD Agent — Solana 代币尽职调查（回放）',
    tagline:
      '对任意 Solana 代币做尽职调查。粘贴合约地址或代币代码——' +
      '备忘录中的每个数字都标注了其背后的 CoinGecko API 调用。',
    notice:
      '回放模式 —— 本页所有数据录制自 2026-12-09 的 CoinGecko 实时数据。' +
      '完整实时版可从本仓库运行（见 README）。',
    sourcesTitle: '数据来源 — 每个数字背后的接口调用',
    chartTitle: '价格走势（30 天）',
    footer:
      '数据由 CoinGecko API 提供（Data by CoinGecko API）。风险评估是 DD Agent 基于该数据、' +
      '用自有确定性规则计算的结果（规则公开于 src/score.ts），不是 CoinGecko 的字段。' +
      '本工具是研究工具，不构成投资建议。',
    loading: '正在加载录制结果…',
    loadFailed: '录制结果加载失败：',
    recorded: '录制于',
    callsOk: '次调用成功',
    high: '最高',
    low: '最低',
    chartAgg: 'CoinGecko market_chart 聚合数据',
    chartPool: '最大池子每日收盘价',
    overWindow: '区间涨跌',
    fetched: '获取于',
    via: '通过',
    ok: '成功',
    failed: '失败',
    walletCase: '钱包尽调',
    radarCase: '新币雷达',
    radarTitle: '新币雷达 — 最新 Solana 池子，用同一套规则筛查',
    radarMeta: (fetchedAt, source) => `录制于 ${fetchedAt} · 来源：${source}`,
    colToken: '代币',
    colScore: '评分',
    colTop10: '前十占比',
    colMint: '铸币权限',
    colFreeze: '冻结权限',
    fullDd: '完整尽调',
  },
};

let lang = 'en';
try {
  if (window.localStorage.getItem('dd-agent-lang') === 'zh') lang = 'zh';
} catch {
  // storage unavailable — in-page state only
}
let manifest = null;
let currentCaseId = null;
let currentBody = null;
let radarBody = null;
const footerHtmlEn = footerNoteEl.innerHTML;

function t() {
  return UI[lang];
}

/** Mirror of the server-side via localizer (src/i18n.ts) for the calls panel. */
function localizeVia(via) {
  if (lang !== 'zh') return via;
  const FALLBACK_EN = ' (fallback — configured CoinGecko key rejected, HTTP 401)';
  const FALLBACK_ZH = '（备用通道 — 配置的 CoinGecko 密钥被拒绝，HTTP 401）';
  let out = via;
  if (out.endsWith(FALLBACK_EN)) out = out.slice(0, -FALLBACK_EN.length) + FALLBACK_ZH;
  const BASE = {
    'CoinGecko Pro API (official SDK)': 'CoinGecko Pro API（官方 SDK）',
    'CoinGecko Demo API (official SDK)': 'CoinGecko Demo API（官方 SDK）',
    'CoinGecko public API (no key)': 'CoinGecko 公共 API（无密钥）',
    'GeckoTerminal public API': 'GeckoTerminal 公共 API',
  };
  for (const [en, zh] of Object.entries(BASE)) {
    if (out === en) return zh;
    if (out.startsWith(en + '（')) return zh + out.slice(en.length);
  }
  return out;
}

// ------------------------------------------------------------ rendering
// (Memo/chart/Sources rendering mirrors web/app.js so a replayed memo
// looks and behaves exactly like the live one.)

const priceFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 5,
});

function renderChart(history) {
  const points = history && Array.isArray(history.points) ? history.points : [];
  if (points.length < 2) {
    chartWrapEl.hidden = true;
    chartEl.innerHTML = '';
    return;
  }
  const W = 720;
  const H = 240;
  const PAD = { top: 14, right: 10, bottom: 24, left: 10 };
  const prices = points.map((p) => p.price);
  let min = Math.min(...prices);
  let max = Math.max(...prices);
  if (max === min) {
    max = min * 1.01 + 1e-12;
    min = min * 0.99;
  }
  const span = max - min;
  min -= span * 0.05;
  max += span * 0.05;
  const x = (i) => PAD.left + (i / (points.length - 1)) * (W - PAD.left - PAD.right);
  const y = (v) => PAD.top + (1 - (v - min) / (max - min)) * (H - PAD.top - PAD.bottom);
  const line = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.price).toFixed(1)}`)
    .join(' ');
  const area =
    `${line} L${x(points.length - 1).toFixed(1)},${(H - PAD.bottom).toFixed(1)} ` +
    `L${x(0).toFixed(1)},${(H - PAD.bottom).toFixed(1)} Z`;
  const dateOf = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);
  const first = points[0];
  const last = points[points.length - 1];
  const changePct = ((last.price - first.price) / first.price) * 100;
  chartEl.innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily price chart">` +
    `<path class="chart-area" d="${area}"></path>` +
    `<path class="chart-line" d="${line}"></path>` +
    `<line class="chart-axis" x1="${PAD.left}" y1="${H - PAD.bottom}" x2="${W - PAD.right}" y2="${H - PAD.bottom}"></line>` +
    `<text class="chart-label" x="${PAD.left}" y="${PAD.top - 2}">${t().high} ${escHtml(priceFmt.format(Math.max(...prices)))}</text>` +
    `<text class="chart-label" x="${PAD.left}" y="${H - PAD.bottom - 4}">${t().low} ${escHtml(priceFmt.format(Math.min(...prices)))}</text>` +
    `<text class="chart-label" x="${PAD.left}" y="${H - 6}">${escHtml(dateOf(first.ts))}</text>` +
    `<text class="chart-label" x="${W - PAD.right}" y="${H - 6}" text-anchor="end">${escHtml(dateOf(last.ts))}</text>` +
    '</svg>';
  chartSourceEl.textContent =
    `— ${history.source === 'market_chart' ? t().chartAgg : t().chartPool}` +
    `${history.callId ? ` [${history.callId}]` : ''} · ${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}% ${t().overWindow}`;
  chartWrapEl.hidden = false;
}

function escHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Inline markdown: code, bold, italic, bare URLs, citation chips. */
function inline(text) {
  let out = escHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^A-Za-z0-9_])_([^_]+)_/g, '$1<em>$2</em>');
  out = out.replace(
    /https?:\/\/[^\s<)]+/g,
    (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`,
  );
  out = out.replace(
    /\[(c\d+)\]/g,
    '<button type="button" class="cite" data-call="$1">[$1]</button>',
  );
  return out;
}

/** Minimal block renderer for the memo's markdown subset. */
function renderMarkdown(md) {
  const lines = md.split('\n');
  const html = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\|.*\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
        rows.push(lines[i].trim());
        i++;
      }
      const cells = (row) => row.slice(1, -1).split('|').map((c) => c.trim());
      let table = '<table><thead><tr>';
      for (const c of cells(rows[0])) table += `<th>${inline(c)}</th>`;
      table += '</tr></thead><tbody>';
      for (const row of rows.slice(2)) {
        table += '<tr>';
        for (const c of cells(row)) table += `<td>${inline(c)}</td>`;
        table += '</tr>';
      }
      html.push(table + '</tbody></table>');
      continue;
    }
    if (/^# /.test(line)) html.push(`<h1>${inline(line.slice(2))}</h1>`);
    else if (/^## /.test(line)) html.push(`<h2>${inline(line.slice(3))}</h2>`);
    else if (/^> /.test(line)) html.push(`<blockquote>${inline(line.slice(2))}</blockquote>`);
    else if (/^- /.test(line)) {
      const items = [];
      while (i < lines.length && /^- /.test(lines[i])) {
        items.push(`<li>${inline(lines[i].slice(2))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    } else if (/^---$/.test(line.trim())) html.push('<hr>');
    else if (line.trim() === '') {
      // paragraph separator
    } else html.push(`<p>${inline(line)}</p>`);
    i++;
  }
  return html.join('\n');
}

function renderCalls(calls) {
  callListEl.innerHTML = '';
  for (const call of calls || []) {
    const li = document.createElement('li');
    li.id = `call-${call.id}`;
    const params = Object.entries(call.params || {})
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const status = call.ok
      ? t().ok
      : `${t().failed}${call.status ? ` (HTTP ${call.status})` : ''}${call.note ? ` — ${call.note}` : ''}`;
    li.innerHTML =
      `<strong>[${call.id}]</strong> <code></code>` +
      `<div class="call-meta"></div>`;
    li.querySelector('code').textContent = call.endpoint + (params ? ` — ${params}` : '');
    li.querySelector('.call-meta').textContent =
      `${t().fetched} ${call.fetchedAt} ${t().via} ${localizeVia(call.via)} — ${status}`;
    callListEl.appendChild(li);
  }
}

function highlightCall(id) {
  document.querySelectorAll('#dd-call-list li.highlight')
    .forEach((el) => el.classList.remove('highlight'));
  const el = document.getElementById(`call-${id}`);
  if (el) {
    el.classList.add('highlight');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

memoEl.addEventListener('click', (ev) => {
  const chip = ev.target.closest('.cite');
  if (chip) highlightCall(chip.dataset.call);
});

// ------------------------------------------------------------ radar view
function caseIdByAddress(address) {
  if (!manifest) return null;
  const hit = manifest.cases.find((c) => c.kind === 'token' && c.address === address);
  return hit ? hit.id : null;
}

function renderRadar() {
  if (!radarBody) return;
  const s = t();
  const r = radarBody.result;
  const sourceLabel = r.sourceNote ? `${r.source} — ${r.sourceNote}` : r.source;
  radarMetaEl.textContent = s.radarMeta(r.fetchedAt, sourceLabel);
  let html = '<table><thead><tr>' +
    `<th>${s.colToken}</th><th>${s.colScore}</th><th>${s.colTop10}</th>` +
    `<th>${s.colMint}</th><th>${s.colFreeze}</th><th></th></tr></thead><tbody>`;
  for (const row of r.rows) {
    const caseId = caseIdByAddress(row.address);
    html += '<tr>' +
      `<td>${escHtml(row.symbol || '?')} <code>${escHtml(row.address.slice(0, 8))}…</code></td>` +
      `<td>${row.score ?? '—'}</td>` +
      `<td>${row.top10Pct != null ? row.top10Pct.toFixed(1) + '%' : '—'}</td>` +
      `<td>${escHtml(row.mintAuthority ?? '—')}</td>` +
      `<td>${escHtml(row.freezeAuthority ?? '—')}</td>` +
      (caseId
        ? `<td><button type="button" data-case="${caseId}">${s.fullDd}</button></td>`
        : '<td>—</td>') +
      '</tr>';
  }
  radarResultsEl.innerHTML = html + '</tbody></table>';
  radarResultsEl.querySelectorAll('button[data-case]').forEach((btn) => {
    btn.addEventListener('click', () => void selectCase(btn.getAttribute('data-case')));
  });
}

// ------------------------------------------------------------ case loading
async function loadJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`);
  return res.json();
}

function caseLabel(c) {
  const s = t();
  if (c.kind === 'wallet') return `${s.walletCase} · BONK #1`;
  if (c.kind === 'radar') return s.radarCase;
  return `${c.symbol} · ${c.score}/100`;
}

function renderPicker() {
  pickerEl.innerHTML = '';
  for (const c of manifest.cases) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = caseLabel(c);
    btn.classList.toggle('active', c.id === currentCaseId);
    btn.addEventListener('click', () => void selectCase(c.id));
    pickerEl.appendChild(btn);
  }
}

function renderMemoBody(c, body) {
  currentBody = body;
  memoEl.innerHTML = renderMarkdown(body.memo);
  if (c.kind === 'token') renderChart(body.history);
  else {
    chartWrapEl.hidden = true;
    chartEl.innerHTML = '';
  }
  renderCalls(body.calls || []);
  mainEl.hidden = false;
  radarViewEl.hidden = true;
  const bits = [`${t().recorded} ${body.gatheredAt || c.gatheredAt || ''}`];
  if (c.callsTotal) bits.push(`${c.callsOk}/${c.callsTotal} ${t().callsOk}`);
  statusEl.textContent = bits.join(' · ');
}

async function selectCase(id) {
  const c = manifest.cases.find((x) => x.id === id);
  if (!c) return;
  currentCaseId = id;
  renderPicker();
  caseDescEl.textContent = c.desc[lang] || c.desc.en;
  statusEl.textContent = t().loading;
  try {
    if (c.kind === 'radar') {
      if (!radarBody) radarBody = await loadJson(`replay-data/${c.files.en}`);
      currentBody = null;
      mainEl.hidden = true;
      radarViewEl.hidden = false;
      renderRadar();
      statusEl.textContent = `${t().recorded} ${radarBody.result.fetchedAt}`;
      return;
    }
    const body = await loadJson(`replay-data/${c.files[lang]}`);
    renderMemoBody(c, body);
  } catch (err) {
    statusEl.textContent = `${t().loadFailed}${err.message}`;
  }
}

// ------------------------------------------------------------ language
function applyLang() {
  const s = t();
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.title = s.title;
  taglineEl.textContent = s.tagline;
  noticeEl.textContent = s.notice;
  sourcesTitleEl.textContent = s.sourcesTitle;
  chartTitleEl.textContent = s.chartTitle;
  radarTitleEl.textContent = s.radarTitle;
  if (lang === 'zh') footerNoteEl.textContent = s.footer;
  else footerNoteEl.innerHTML = footerHtmlEn;
  langEnBtn.classList.toggle('active', lang === 'en');
  langZhBtn.classList.toggle('active', lang === 'zh');
  if (manifest) {
    renderPicker();
    const c = manifest.cases.find((x) => x.id === currentCaseId);
    if (c) caseDescEl.textContent = c.desc[lang] || c.desc.en;
  }
  if (currentBody && currentCaseId !== 'radar') {
    renderChart(currentBody.history);
    renderCalls(currentBody.calls || []);
  }
  if (!radarViewEl.hidden) renderRadar();
}

async function setLang(next) {
  if (next === lang) return;
  lang = next;
  try {
    window.localStorage.setItem('dd-agent-lang', lang);
  } catch {
    // storage unavailable — in-page state only
  }
  applyLang();
  if (currentCaseId && currentCaseId !== 'radar') {
    // Re-render the same recorded run in the other language — the two
    // files were rendered from one set of gathered facts at record time.
    await selectCase(currentCaseId);
  }
}

langEnBtn.addEventListener('click', () => void setLang('en'));
langZhBtn.addEventListener('click', () => void setLang('zh'));

// ------------------------------------------------------------ boot
(async () => {
  applyLang();
  try {
    manifest = await loadJson('replay-data/manifest.json');
    await selectCase(manifest.cases[0].id);
  } catch (err) {
    statusEl.textContent = `${t().loadFailed}${err.message}`;
  }
})();
