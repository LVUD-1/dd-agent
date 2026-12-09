'use strict';
/**
 * DD Agent web UI (skeleton): submits the query to POST /api/dd, renders the
 * returned memo markdown with a small hand-rolled renderer, and turns every
 * [cN] citation into a chip that highlights the matching entry in the
 * Sources panel. All memo text is HTML-escaped before any markdown
 * transform runs — token names come from an external API and are untrusted.
 */

const form = document.getElementById('dd-form');
const input = document.getElementById('dd-query');
const statusEl = document.getElementById('dd-status');
const mainEl = document.getElementById('dd-main');
const memoEl = document.getElementById('dd-memo');
const callListEl = document.getElementById('dd-call-list');
const chartWrapEl = document.getElementById('dd-chart-wrap');
const chartEl = document.getElementById('dd-chart');
const chartSourceEl = document.getElementById('dd-chart-source');

const priceFmt = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: 5,
});

/**
 * Hand-drawn SVG line chart of the daily price series (no chart library).
 * Points come from the /api/dd `history` field: [{ ts (unix seconds),
 * price }]. Renders min/max price labels and first/last date labels.
 */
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
    `<text class="chart-label" x="${PAD.left}" y="${PAD.top - 2}">high ${escHtml(priceFmt.format(Math.max(...prices)))}</text>` +
    `<text class="chart-label" x="${PAD.left}" y="${H - PAD.bottom - 4}">low ${escHtml(priceFmt.format(Math.min(...prices)))}</text>` +
    `<text class="chart-label" x="${PAD.left}" y="${H - 6}">${escHtml(dateOf(first.ts))}</text>` +
    `<text class="chart-label" x="${W - PAD.right}" y="${H - 6}" text-anchor="end">${escHtml(dateOf(last.ts))}</text>` +
    '</svg>';
  chartSourceEl.textContent =
    `— ${history.source === 'market_chart' ? 'aggregated CoinGecko market_chart' : 'largest pool daily closes'}` +
    `${history.callId ? ` [${history.callId}]` : ''} · ${changePct >= 0 ? '+' : ''}${changePct.toFixed(1)}% over the window`;
  chartWrapEl.hidden = false;
}

function escHtml(s) {
  return s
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
  for (const call of calls) {
    const li = document.createElement('li');
    li.id = `call-${call.id}`;
    const params = Object.entries(call.params || {})
      .map(([k, v]) => `${k}=${v}`)
      .join('&');
    const status = call.ok
      ? 'OK'
      : `FAILED${call.status ? ` (HTTP ${call.status})` : ''}${call.note ? ` — ${call.note}` : ''}`;
    li.innerHTML =
      `<strong>[${call.id}]</strong> <code></code>` +
      `<div class="call-meta"></div>`;
    li.querySelector('code').textContent = call.endpoint + (params ? ` — ${params}` : '');
    li.querySelector('.call-meta').textContent =
      `fetched ${call.fetchedAt} via ${call.via} — ${status}`;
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

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const query = input.value.trim();
  if (!query) return;
  statusEl.textContent = 'Gathering data and scoring…';
  mainEl.hidden = true;
  try {
    const res = await fetch('/api/dd', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const body = await res.json();
    if (!res.ok) {
      statusEl.textContent = `Could not complete the run: ${body.error || res.status}`;
      if (Array.isArray(body.calls)) {
        renderCalls(body.calls);
        renderChart(null);
        mainEl.hidden = false;
        memoEl.innerHTML = '';
      }
      return;
    }
    memoEl.innerHTML = renderMarkdown(body.memo);
    renderChart(body.history);
    renderCalls(body.calls);
    mainEl.hidden = false;
    statusEl.textContent = body.keyRejected
      ? 'Note: the configured CoinGecko key was rejected (HTTP 401); this run was served by the public-data fallback and Analyst sections are unavailable.'
      : '';
  } catch (err) {
    statusEl.textContent = `Request failed: ${err.message}`;
  }
});
