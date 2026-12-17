'use strict';

const $ = id => document.getElementById(id);
const pages = { overview: 'Обзор продаж', journal: 'Операции', stock: 'Остатки на складе' };
const charges = { commission: 'Комиссия', logistics: 'Логистика', ads: 'Реклама' };
const titles = { revenue: 'Выручка', cost: 'Себестоимость', fees: 'Расходы', profit: 'Прибыль', value: 'В остатках' };
const colors = { commission: '#087b64', logistics: '#6883d7', ads: '#f0a24d' };
const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const month = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const money = v => number.format(v / 100) + ' ₽';
const pct = (v, base) => base ? number.format(100 * v / base) + '%' : '–';
const day = d => d.split('-').reverse().join('.');
const shortDay = d => `${d.slice(-2)} ${month[Number(d.slice(5, 7)) - 1]}`;
const isoToday = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const nameOf = id => data.products.find(p => p.id === id).name;
const signed = n => n < 0 ? 'negative' : n > 0 ? 'positive' : '';
const productMark = id => `<span class="mark p${id}">${nameOf(id).slice(-1)}</span>${nameOf(id)}`;
const market = m => `<span class="market ${m}">${m === 'WB' ? 'WB' : 'Ozon'}</span>`;
const empty = text => `<div class="empty">${text}</div>`;
let data, range = null, grouping = 'product', kind = 'all';
const page = () => Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';

async function api(url, body) {
  const res = await fetch(url, body ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  } : {});
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Сервер не ответил.');
  return result;
}

function notice(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}
function error(modal, msg = '') {
  const el = modal.querySelector('.error');
  el.textContent = msg;
  el.hidden = !msg;
}

function dateRange(d) {
  if (d.start === d.end) return day(d.start);
  if (d.start.slice(0, 4) !== d.end.slice(0, 4)) return `${day(d.start)} – ${day(d.end)}`;
  const start = d.start.slice(0, 7) === d.end.slice(0, 7) ? d.start.slice(-2) : shortDay(d.start);
  return `${start} – ${shortDay(d.end)} ${d.end.slice(0, 4)}`;
}

async function load(filter, message = '') {
  try {
    const query = filter ? '?' + new URLSearchParams(filter) : '';
    data = await api('/api/report' + query);
    range = filter;
    notice(message);
    render();
  } catch (e) {
    $('screen').innerHTML = empty('Не удалось получить отчёт. Перезагрузите страницу.');
    notice([message, e.message].filter(Boolean).join(' '));
  }
}

function kpis() {
  const s = data.summary;
  const captions = {
    profit: `Маржа <b>${pct(s.profit, s.revenue)}</b>`,
    revenue: `Продано ${s.qty} шт.`,
    cost: 'По методу FIFO',
    fees: s.revenue ? `${pct(s.fees, s.revenue)} от выручки` : 'Затраты площадок',
    value: `${s.stock} шт. на ${shortDay(data.end)}`
  };
  return `<section class="kpis">${['profit','revenue','cost','fees','value'].map(k =>
    `<button type="button" class="kpi ${k}" data-kpi="${k}">
       <span>${titles[k]}${icon('open')}</span>
       <strong class="${Math.abs(s[k]) > 99999999 ? 'big' : ''}">${money(s[k])}</strong>
       <small>${captions[k]}</small>
     </button>`).join('')}</section>`;
}

function toggle(items, value, attr) {
  return `<div class="seg">${Object.entries(items).map(([v, title]) =>
    `<button type="button" aria-pressed="${v === value}" data-${attr}="${v}">${title}</button>`).join('')}</div>`;
}

function groupTable() {
  const byProduct = grouping === 'product';
  const values = byProduct ? data.byProduct : data.byMarket;
  function row(label, s, key) {
    return `<tr ${key ? `data-group="${key}"` : ''}>
      <td>${key ? `<button class="row">${label}</button>` : label}</td>
      <td>${money(s.revenue)}</td><td>${money(s.cost)}</td><td>${money(s.fees)}</td>
      <td class="${signed(s.profit)}"><b>${money(s.profit)}</b></td>
      <td><span class="percent ${signed(s.profit)}">${pct(s.profit, s.revenue)}</span></td>
    </tr>`;
  }
  return `<section class="panel performance">
    <div class="section-head"><h2>Финансовый результат</h2>
      ${toggle({product:'Товары',market:'Площадки'}, grouping, 'grouping')}</div>
    <div class="scroll"><table>
      <thead><tr><th>${byProduct ? 'Товар' : 'Площадка'}</th><th>Выручка</th><th title="Себестоимость">Себест.</th><th>Расходы</th><th>Прибыль</th><th>Маржа</th></tr></thead>
      <tbody>${Object.entries(values).map(([key, s]) => row(byProduct ? productMark(+key) : market(key), s, key)).join('')}</tbody>
      <tfoot>${row('Итого', data.summary)}</tfoot>
    </table></div></section>`;
}

function expenseChart() {
  const s = data.summary;
  let offset = 0;
  const slices = Object.keys(charges).filter(k => s[k]).map(k => {
    const start = offset;
    offset += 100 * s[k] / s.fees;
    return `${colors[k]} ${start}% ${offset}%`;
  });
  const donut = slices.length ? `background:conic-gradient(${slices.join(',')})` : '';
  return `<section class="panel charges">
    <div class="section-head"><h2>Структура расходов</h2><button class="icon" aria-label="Расходы по продажам" data-kpi="fees">${icon('open')}</button></div>
    <div class="distribution">
      <button class="ring" data-kpi="fees" aria-label="Расходы ${money(s.fees)}" style="${donut}"><span>Всего<b>${money(s.fees)}</b></span></button>
      <div class="legend">${Object.entries(charges).map(([k, title]) =>
        `<button data-kpi="${k}"><span><i style="background:${colors[k]}"></i>${title}</span><b>${money(s[k])}</b></button>`).join('')}
      </div>
    </div></section>`;
}

function journal(recent = false) {
  let ops = [
    ...data.sales.map(r => ({ ...r, type: 'sale', price: r.unit_price })),
    ...data.receipts.map(r => ({ ...r, type: 'receipt', price: r.unit_cost })),
  ].sort((a, b) => b.day.localeCompare(a.day) || b.type.localeCompare(a.type) || b.id - a.id);
  if (recent) ops = ops.slice(0, 6);
  else if (kind !== 'all') ops = ops.filter(r => r.type === kind);
  const title = recent ? 'Последние операции' : 'Журнал операций';
  const action = recent ? `<a class="link" href="#journal">Все операции ${icon('right')}</a>` :
    toggle({all:'Все',sale:'Продажи',receipt:'Поступления'}, kind, 'kind');
  return `<section class="panel journal">
    <div class="section-head"><h2>${title}</h2>${action}</div>${ops.length ?
    `<div class="scroll"><table>
      <thead><tr><th>Дата</th><th>Операция</th><th>Товар</th><th>Площадка</th><th>Кол-во</th><th>Цена за шт.</th><th>Сумма</th><th>Прибыль</th><th></th></tr></thead>
      <tbody>${ops.map(r => `<tr data-${r.type}="${r.id}">
        <td>${day(r.day)}</td><td><button class="row"><span class="type ${r.type}">${icon(r.type === 'sale' ? 'open' : 'down')}${r.type === 'sale' ? 'Продажа' : 'Поступление'}</span></button></td>
        <td>${nameOf(r.product_id)}</td><td>${r.market ? market(r.market) : '<span class="muted">–</span>'}</td>
        <td>${r.qty} шт.</td><td>${money(r.price)}</td><td><b>${money(r.qty * r.price)}</b></td>
        <td class="${signed(r.profit)}">${r.type === 'sale' ? money(r.profit) : '<span class="muted">–</span>'}</td>
        <td>${icon('next')}</td></tr>`).join('')}</tbody>
    </table></div>` : empty('За этот период операций нет.')}</section>`;
}

function inventory() {
  const rows = data.products.map(p => {
    const lots = data.lots.filter(l => l.product_id === p.id && l.remaining);
    const units = lots.reduce((v,r) => v + r.remaining, 0);
    const value = lots.reduce((v,r) => v + r.value, 0);
    return `<section class="panel">
      <div class="section-head"><h2>${productMark(p.id)}</h2><b>${units} шт. · ${money(value)}</b></div>
      ${lots.length ? `<div class="scroll"><table>
        <thead><tr><th>Партия</th><th>Поступило</th><th>Списано</th><th>Осталось</th><th>Цена за шт.</th><th>Остаток, ₽</th></tr></thead>
        <tbody>${lots.map(r => `<tr data-receipt="${r.id}"><td><button class="row">№${r.id} от ${day(r.day)}</button></td>
          <td>${r.qty}</td><td>${r.qty-r.remaining}</td><td>${r.remaining}</td>
          <td>${money(r.unit_cost)}</td><td><b>${money(r.value)}</b></td></tr>`).join('')}</tbody>
       </table></div>` : empty('Нет непроданных единиц.')}
    </section>`;
  });
  return `<div class="balance"><span>На конец ${day(data.end)} · ${data.summary.stock} шт.</span>
          <strong>${money(data.summary.value)}</strong><small>В сумме учтены все операции до этой даты включительно.</small></div>${rows.join('')}`;
}

function render() {
  if (!data) return;
  const name = page();
  document.querySelectorAll('nav a').forEach(a => {
    if (a.hash === '#' + name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  $('pageTitle').textContent = pages[name];
  document.title = pages[name] + ' · EXPIM';
  $('newBtn').disabled = $('periodBtn').disabled = false;
  $('resetBtn').disabled = !data.added;
  $('resetBtn').title = data.added ? 'Удалить добавленные операции и вернуть пример' : 'Исходный пример';
  $('period').textContent = dateRange(data);
  $('filters').hidden = !range;
  $('filters').innerHTML = range ? '<button class="link" data-clear>Показать весь период ' + icon('close') + '</button>' : '';
  $('screen').innerHTML = name === 'journal' ? journal() : name === 'stock' ? inventory() :
    kpis() + `<div class="split">${groupTable()}${expenseChart()}</div>` + journal(true);
}

function line(label, value, cls = '') {
  return `<div class="line ${cls}"><span>${label}</span><b>${value}</b></div>`;
}
function detail(title, html) {
  $('detailTitle').textContent = title;
  $('detailBody').innerHTML = html;
  if (!$('detail').open) $('detail').showModal();
  $('detail').scrollTop = 0;
}
function showSale(id) {
  const s = data.sales.find(r => r.id === id);
  const lines = s.lots.map(r =>
    line(`Партия №${r.id} от ${day(r.day)}<br><small>${r.qty} × ${money(r.unit_cost)}</small>`, money(r.qty*r.unit_cost))).join('');
  detail(`Продажа №${id} · ${day(s.day)}`, `<p>${market(s.market)} ${nameOf(s.product_id)} · ${s.external_id}</p>
    ${line(`Выручка <small>${s.qty} × ${money(s.unit_price)}</small>`, money(s.revenue))}
    <h3>Списание по FIFO</h3>${lines}${line('Себестоимость', money(s.cost), 'total')}
    <h3>Расходы на продажу</h3>${Object.keys(charges).map(k => line(charges[k], money(s[k]))).join('')}
    ${line('Всего расходов', money(s.fees), 'total')}
    <div class="calculation">${line('Прибыль', money(s.profit), signed(s.profit))}
    <small>${money(s.revenue)} − ${money(s.cost)} − ${money(s.fees)}</small>
    ${line('Маржа', pct(s.profit, s.revenue))}</div>`);
}
function showReceipt(id) {
  const r = data.lots.find(l => l.id === id);
  detail(`Партия №${id} · ${day(r.day)}`, `<p>${productMark(r.product_id)}</p>
    ${line('Поступило', `${r.qty} шт. × ${money(r.unit_cost)}`)}
    ${line('Стоимость закупки', money(r.qty * r.unit_cost))}
    <h3>На конец ${day(data.end)}</h3>
    ${line('Списано', `${r.qty - r.remaining} шт.`)}
    ${line('На складе', `${r.remaining} шт.`)}
    ${line('Стоимость остатка', money(r.value), 'total')}`);
}
function showMetric(key, group = null) {
  if (key === 'value') { location.hash = 'stock'; return; }
  let title = titles[key] || charges[key];
  let rows = data.sales;
  if (group) {
    const product = grouping === 'product';
    rows = rows.filter(r => product ? r.product_id === +group : r.market === group);
    title += ' · ' + (product ? nameOf(+group) : group);
  }
  const total = field => rows.reduce((v, r) => v + r[field], 0);
  const extra = key === 'profit' ? `<div class="calculation">
    ${line('Выручка', money(total('revenue')))}
    ${line('Себестоимость', money(total('cost')))}
    ${line('Расходы', money(total('fees')))}
    ${line('Прибыль', money(total('profit')), 'total')}
    ${line('Маржа', pct(total('profit'), total('revenue')))}</div>` :
    line('Итого', money(total(key)), 'total');
  detail(title, `<p class="hint">${dateRange(data)}</p>${extra}
    <h3>По продажам</h3>${rows.length ? rows.map(s =>
      `<button class="drill" data-sale="${s.id}"><span>${shortDay(s.day)} · ${nameOf(s.product_id)} · ${market(s.market)}</span>
      <b>${money(s[key])}</b>${icon('next')}</button>`).join('') : empty('Продаж нет.')}`);
}

document.addEventListener('click', event => {
  const el = event.target.closest('button, tr');
  if (!el) return;
  const d = (el.closest('tr') || el).dataset;
  if ('close' in d) el.closest('dialog').close();
  else if (d.kpi) showMetric(d.kpi);
  else if (d.sale) showSale(+d.sale);
  else if (d.receipt) showReceipt(+d.receipt);
  else if (d.group) showMetric('profit', d.group);
  else if (d.grouping) { grouping = d.grouping; render(); }
  else if (d.kind) { kind = d.kind; render(); }
  else if ('clear' in d) load(null);
});

const form = $('entryForm');
function setFields() {
  const sale = form.elements.kind.value === 'sale';
  $('saleFields').disabled = $('saleFields').hidden = !sale;
  $('priceLabel').textContent = sale ? 'Цена продажи, ₽/шт.' : 'Цена закупки, ₽/шт.';
  error($('entryModal'));
}
form.addEventListener('change', e => { if (e.target.name === 'kind') setFields(); });
$('newBtn').onclick = () => {
  form.reset();
  form.elements.sku.innerHTML = data.products.map(p => `<option value="${p.sku}">${p.name}</option>`).join('');
  form.elements.market.innerHTML = data.markets.map(m => `<option>${m}</option>`).join('');
  form.elements.day.value = range ? data.end : isoToday();
  if (page() === 'journal' && kind === 'sale') form.elements.kind.value = 'sale';
  setFields();
  $('entryModal').showModal();
};
form.onsubmit = async e => {
  e.preventDefault();
  const button = form.querySelector('[type=submit]');
  if (button.disabled) return;
  const body = Object.fromEntries(new FormData(form));
  button.disabled = true;
  try {
    await api('/api/operations', body);
    $('entryModal').close();
    kind = 'all';
    const outside = range && (body.day < range.start || body.day > range.end);
    await load(outside ? null : range, 'Операция сохранена.' + (outside ? ' Показан весь период.' : ''));
  } catch (err) { error($('entryModal'), err.message); }
  finally { button.disabled = false; }
};
$('periodBtn').onclick = () => {
  const f = $('rangeForm').elements;
  f.start.value = data.start;
  f.end.value = data.end;
  error($('calendarModal'));
  $('calendarModal').showModal();
};
$('rangeForm').onsubmit = e => {
  e.preventDefault();
  const filter = Object.fromEntries(new FormData(e.target));
  if (filter.start > filter.end) return error($('calendarModal'), 'Начальная дата позже конечной.');
  $('calendarModal').close();
  load(filter);
};
$('clearRange').onclick = () => { $('calendarModal').close(); load(null); };
$('resetBtn').onclick = () => {
  $('resetText').textContent = `Будут удалены только добавленные операции (${data.added}). Отменить это действие нельзя.`;
  error($('resetModal'));
  $('resetModal').showModal();
};
$('confirmReset').onclick = async () => {
  $('confirmReset').disabled = true;
  try {
    await api('/api/reset', {confirm:true});
    $('resetModal').close();
    kind = 'all';
    await load(null, 'Исходные данные восстановлены.');
  } catch (e) { error($('resetModal'), e.message); }
  finally { $('confirmReset').disabled = false; }
};
window.onhashchange = () => {
  notice();
  $('detail').close();
  render();
  window.scrollTo(0, 0);
};
load(null);
