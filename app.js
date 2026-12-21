/* Калькулятор заказа: прайсы, история цен, заказы. Данные — в localStorage. */
(function () {
  'use strict';
  const P = window.OrderParser;
  const STORE_KEY = 'orderCalc.v1';
  const DISTS = ['EU', 'NON EU'];

  // ---------- состояние ----------
  // В Windows-приложении (Electron) данные лежат в файле через window.desktop, в браузере — в localStorage.
  const D = window.desktop || null;
  if (D) document.body.classList.add('desktop');
  const defaults = () => ({ priceLists: [], orders: [], rate: 25, rateDate: null, supplier: '', draft: {}, feedback: [], telegram: '', sounds: { greet: true, add: true, order: true } });
  let S = load();
  let lastSavedAt = null;
  function load() {
    try {
      const raw = D ? D.loadData() : localStorage.getItem(STORE_KEY);
      return Object.assign(defaults(), JSON.parse(raw || '{}'));
    } catch (e) {
      console.error('Не удалось прочитать данные', e);
      setTimeout(() => toast('Файл данных повреждён. Восстановите автокопию: «Настройки».'), 500);
      return defaults();
    }
  }
  function save() {
    try {
      const json = JSON.stringify(S);
      if (D) { const r = D.saveData(json); if (r !== true) throw new Error(r || 'ошибка записи'); }
      else localStorage.setItem(STORE_KEY, json);
      lastSavedAt = new Date();
      const sb = document.getElementById('sbSaved');
      if (sb) sb.textContent = 'Сохранено ' + lastSavedAt.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      console.error('Не удалось сохранить', e);
      toast('Не удалось сохранить: ' + e.message);
    }
  }
  const dataSize = () => (D ? D.dataSize() : (localStorage.getItem(STORE_KEY) || '').length);

  // ---------- утилиты ----------
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = d => { if (!d) return ''; const [y, m, dd] = d.slice(0, 10).split('-'); return `${dd}.${m}.${y}`; };
  const fmtDateTime = iso => { const d = new Date(iso); return d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }); };
  const fmtEur = n => (Math.round(n * 100) / 100).toLocaleString('ru-RU', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €';
  const fmtCzk = n => Math.round(n).toLocaleString('ru-RU') + ' Kč';
  const rate = () => (S.rate > 0 ? S.rate : 0);
  const sortedLists = () => S.priceLists.slice().sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  const latestList = () => { const l = sortedLists(); return l[l.length - 1] || null; };
  const listById = id => S.priceLists.find(l => l.id === id) || null;
  const distClass = d => (d === 'NON EU' ? 'noneu' : 'eu');

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 2200);
  }
  // ---------- звуки (можно выключить в «Настройки») ----------
  const SOUND_FILES = { greet: 'assets/greet.mp3', add: 'assets/add.mp3', order: 'assets/order.mp3' };
  const _audio = {};
  const soundOn = k => !S.sounds || S.sounds[k] !== false;
  function playSound(k) {
    if (!soundOn(k) || !SOUND_FILES[k]) return null;
    try {
      const a = _audio[k] || (_audio[k] = new Audio(SOUND_FILES[k]));
      a.currentTime = 0;
      const pr = a.play(); if (pr && pr.catch) pr.catch(() => { /* нет звука — не страшно */ });
      return a;
    } catch (e) { return null; }
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Скопировано'); }
    catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove(); toast('Скопировано');
    }
  }

  const COLOR_CSS = {
    black: '#111', jetblack: '#000', blueblack: '#1e2a44', white: '#fff', grey: '#9ca3af', gray: '#9ca3af', silver: '#d1d5db',
    gold: '#d4af37', blue: '#2563eb', navy: '#1e3a8a', icyblue: '#a5d8ff', iceblue: '#a5d8ff', red: '#dc2626', green: '#16a34a',
    yellow: '#facc15', purple: '#7e22ce', violet: '#8b5cf6', pink: '#f9a8d4', lightpink: '#fbcfe8', orange: '#f97316',
    lavender: '#c4b5fd', lilac: '#c8a2c8', mint: '#a7f3d0', graphite: '#4b5563', cream: '#f5f0dc', teal: '#0d9488',
    ultramarine: '#3f51b5', charcoal: '#36454f', greygreen: '#8a9a8a', graygreen: '#8a9a8a', obsidian: '#1f1f24',
    burgundy: '#800020', glacier: '#dbeafe', blueshadow: '#4a5d7e', titanium: '#878681', nile: '#7fa99b', arcticseal: '#c9d6df',
  };
  const colorCss = c => { const k = String(c).toLowerCase().replace(/[^a-z]/g, ''); return COLOR_CSS[k] || null; };

  // ---------- история цен ----------
  /** Индекс цен по каждому прайсу: variantKey→price, itemKey→minPrice */
  function indexOf(list) {
    const v = new Map(), m = new Map();
    for (const it of list.items) for (const va of it.variants) {
      v.set(P.variantKey(it.model, it.dist, va.color), va.price);
      const ik = P.itemKey(it.model, it.dist);
      m.set(ik, Math.min(m.has(ik) ? m.get(ik) : Infinity, va.price));
    }
    return { v, m };
  }
  const _idxCache = new Map();
  function idx(list) {
    const sig = list.id + ':' + list.items.length + ':' + (list.updatedAt || list.createdAt);
    if (!_idxCache.has(sig)) _idxCache.set(sig, indexOf(list));
    return _idxCache.get(sig);
  }
  /** Сравнить цену с предыдущими прайсами (ищем назад до первого совпадения) */
  function priceChange(list, model, dist, color, price) {
    const all = sortedLists();
    const pos = list ? all.findIndex(l => l.id === list.id) : all.length;
    const prevLists = (pos < 0 ? all : all.slice(0, pos)).filter(l => !list || l.id !== list.id).reverse();
    if (!prevLists.length) return null; // первый прайс — сравнивать не с чем
    const vk = P.variantKey(model, dist, color);
    for (const l of prevLists) {
      const i = idx(l);
      if (i.v.has(vk)) return { prev: i.v.get(vk), diff: round2(price - i.v.get(vk)), date: l.date };
    }
    return { isNew: true };
  }
  const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
  const round2 = n => Math.round(n * 100) / 100;
  function badge(ch) {
    if (!ch) return '';
    if (ch.isNew) return '<span class="badge new" title="Раньше в прайсах не было">новое</span>';
    if (!ch.diff) return '';
    const up = ch.diff > 0;
    return `<span class="badge ${up ? 'up' : 'down'}" title="Было ${fmtEur(ch.prev)} (прайс от ${fmtDate(ch.date)})">${up ? '▲ +' : '▼ −'}${fmtEur(Math.abs(ch.diff))}</span>`;
  }

  // ---------- черновик заказа ----------
  // draft: { variantKey: qty } — ключ по модели/дистрибуции/цвету, поэтому переживает смену прайса
  function qtyOf(vk) { return S.draft[vk] || 0; }
  function setQty(vk, q) {
    q = Math.max(0, Math.floor(Number(q) || 0));
    if (q) S.draft[vk] = q; else delete S.draft[vk];
    save();
  }
  let currentListId = null;
  function currentList() { return listById(currentListId) || latestList(); }

  function draftLines(list) {
    const lines = [];
    if (!list) return lines;
    for (const it of list.items) for (const va of it.variants) {
      const vk = P.variantKey(it.model, it.dist, va.color);
      const q = qtyOf(vk);
      if (q) lines.push({ vk, model: it.model, dist: it.dist, group: it.group, color: va.color, price: va.price, qty: q });
    }
    return lines;
  }
  function totalsOf(lines, r) {
    const qty = lines.reduce((s, l) => s + l.qty, 0);
    const eur = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
    return { qty, eur, czk: Math.round(eur * r), positions: lines.length };
  }
  function updateTotals(skipCart) {
    const lines = draftLines(currentList());
    const t = totalsOf(lines, rate());
    $('#tQty').textContent = t.qty;
    $('#tPositions').textContent = t.positions;
    $('#tEur').textContent = fmtEur(t.eur);
    $('#tCzk').textContent = fmtCzk(t.czk);
    $('#checkoutBtn').disabled = !t.qty;
    const eu = lines.filter(l => l.dist === 'EU').reduce((s, l) => s + l.qty, 0);
    const ne = t.qty - eu;
    $('#tDist').textContent = t.qty ? [eu ? `EU ${eu}` : '', ne ? `NON EU ${ne}` : ''].filter(Boolean).join(' · ') : '';
    // в черновике есть позиции, которых нет в выбранном прайсе
    const missing = Object.keys(S.draft).length - lines.length;
    $('#tMissing').textContent = missing > 0 ? `${missing} поз. из черновика нет в выбранном прайсе — они не попадут в заказ` : '';
    $('#tMissing').classList.toggle('hidden', !(missing > 0));
    if (!skipCart) renderCart(lines);
  }
  function renderCart(lines) {
    const sorted = lines.slice().sort((a, b) => DISTS.indexOf(a.dist) - DISTS.indexOf(b.dist));
    $('#cartList').innerHTML = sorted.length ? sorted.map(l => {
      const css = colorCss(l.color);
      return `<div class="cart-item" data-vk="${esc(l.vk)}" data-price="${l.price}">
        <div class="top"><span>${esc(l.model)}</span><span data-cart-sum>${fmtEur(l.qty * l.price)}</span></div>
        <div class="sub"><span class="badge ${distClass(l.dist)}">${l.dist}</span>${css ? `<span class="dot" style="background:${css}"></span>` : ''}<span class="cart-color">${esc(l.color || '—')}</span><span class="cart-each">по ${fmtEur(l.price)}</span></div>
        <div class="cart-qty"><div class="stepper"><button data-cart-step="-1" title="Меньше">−</button><input type="number" min="0" value="${l.qty}" data-cart-qty aria-label="Количество"><button data-cart-step="1" title="Больше">+</button></div>
          <button class="x" data-cart-del title="Убрать из заказа" aria-label="Убрать из заказа">✕</button></div></div>`;
    }).join('') : '<div class="cart-empty">Корзина пуста.<br>Нажмите «+» у нужного цвета.</div>';
  }
  // синхронизировать строку в таблице заказа с количеством из корзины
  function syncOrderRow(vk) {
    const q = qtyOf(vk);
    const row = $$('#orderBody .variant').find(r => r.dataset.vk === vk);
    if (row) { $('[data-qty]', row).value = q || ''; row.classList.toggle('selected', q > 0); }
  }
  $('#cartList').addEventListener('click', e => {
    const item = e.target.closest('.cart-item');
    if (!item) return;
    const vk = item.dataset.vk;
    const step = e.target.closest('[data-cart-step]');
    if (step) {
      const d = Number(step.dataset.cartStep);
      if (d > 0) playSound('add');
      setQty(vk, qtyOf(vk) + d);
    } else if (e.target.closest('[data-cart-del]')) {
      setQty(vk, 0);
    } else return;
    syncOrderRow(vk);
    updateTotals();
  });
  // ввод числа: корзину не перерисовываем, чтобы не терять фокус
  $('#cartList').addEventListener('input', e => {
    if (!e.target.matches('[data-cart-qty]')) return;
    if (e.target.value === '') return; // поле очищено — ждём ввода или ухода с поля
    const item = e.target.closest('.cart-item');
    const vk = item.dataset.vk;
    setQty(vk, e.target.value);
    $('[data-cart-sum]', item).textContent = fmtEur(round2(qtyOf(vk) * Number(item.dataset.price)));
    syncOrderRow(vk);
    updateTotals(true);
  });
  // ушли с поля (или Enter): 0 / пусто — позиция убирается, корзина перерисовывается
  $('#cartList').addEventListener('change', e => {
    if (!e.target.matches('[data-cart-qty]')) return;
    const vk = e.target.closest('.cart-item').dataset.vk;
    setQty(vk, e.target.value);
    syncOrderRow(vk);
    updateTotals();
  });

  // ---------- вкладка «Заказ» ----------
  function renderOrderListSelect() {
    const sel = $('#orderList');
    const lists = sortedLists().reverse();
    if (!lists.find(l => l.id === currentListId)) currentListId = lists[0] ? lists[0].id : null;
    sel.innerHTML = lists.map((l, i) => `<option value="${l.id}" ${l.id === currentListId ? 'selected' : ''}>${fmtDate(l.date)} · ${esc(l.supplier || 'поставщик')} · ${countVariants(l)} поз.${i === 0 ? ' (последний)' : ''}</option>`).join('') || '<option>— нет прайсов —</option>';
  }
  const countVariants = l => l.items.reduce((s, it) => s + it.variants.length, 0);

  function renderOrder() {
    renderOrderListSelect();
    const list = currentList();
    const body = $('#orderBody');
    if (!list) {
      body.innerHTML = `<div class="empty">Прайсов пока нет.<br><br><button class="primary" data-goto="lists">Загрузить первый прайс</button></div>`;
      updateTotals();
      return;
    }
    const q = $('#orderSearch').value.trim().toLowerCase();
    const onlySel = $('#onlySelected').checked;
    const onlyCh = $('#onlyChanged').checked;
    const r = rate();
    let html = '';
    for (const dist of DISTS) {
      const items = list.items.filter(it => it.dist === dist);
      if (!items.length) continue;
      const groups = new Map();
      for (const it of items) {
        const variants = it.variants.map(va => {
          const vk = P.variantKey(it.model, it.dist, va.color);
          return { va, vk, ch: priceChange(list, it.model, it.dist, va.color, va.price) };
        }).filter(x => {
          if (onlySel && !qtyOf(x.vk)) return false;
          if (onlyCh && !(x.ch && (x.ch.isNew || x.ch.diff))) return false;
          if (q && !(it.model + ' ' + x.va.color + ' ' + (it.group || '')).toLowerCase().includes(q)) return false;
          return true;
        });
        if (!variants.length) continue;
        const g = it.group || 'Другое';
        if (!groups.has(g)) groups.set(g, []);
        groups.get(g).push({ it, variants });
      }
      if (!groups.size) continue;
      const cnt = [...groups.values()].reduce((s, a) => s + a.length, 0);
      html += `<div class="dist ${distClass(dist)}"><div class="dist-head"><span>${dist}</span><span class="small">${cnt} ${plural(cnt, 'модель', 'модели', 'моделей')}</span></div>`;
      for (const [g, arr] of groups) {
        html += `<div class="group-head">${esc(g)}</div>`;
        for (const { it, variants } of arr) {
          html += `<div class="item"><div class="item-name">${esc(it.model)}</div><div class="variants">`;
          for (const { va, vk, ch } of variants) {
            const qty = qtyOf(vk);
            const css = colorCss(va.color);
            html += `<div class="variant ${qty ? 'selected' : ''}" data-vk="${esc(vk)}">
              <div class="color">${css ? `<span class="dot" style="background:${css}"></span>` : ''}${esc(va.color || '—')}</div>
              <div class="price"><b>${fmtEur(va.price)}</b>${badge(ch)}</div>
              <div class="czk">${r ? fmtCzk(va.price * r) : ''}</div>
              <div class="stepper"><button data-step="-1">−</button><input type="number" min="0" value="${qty || ''}" placeholder="0" data-qty><button data-step="1">+</button></div>
            </div>`;
          }
          html += `</div></div>`;
        }
      }
      html += `</div>`;
    }
    body.innerHTML = html || `<div class="empty">Ничего не найдено</div>`;
    updateTotals();
  }

  $('#orderBody').addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const row = b.closest('.variant');
    const input = $('[data-qty]', row);
    const q = Math.max(0, (Number(input.value) || 0) + Number(b.dataset.step));
    if (Number(b.dataset.step) > 0) playSound('add');
    input.value = q || '';
    setQty(row.dataset.vk, q);
    row.classList.toggle('selected', q > 0);
    updateTotals();
  });
  $('#orderBody').addEventListener('input', e => {
    if (!e.target.matches('[data-qty]')) return;
    const row = e.target.closest('.variant');
    setQty(row.dataset.vk, e.target.value);
    row.classList.toggle('selected', qtyOf(row.dataset.vk) > 0);
    updateTotals();
  });
  $('#orderList').addEventListener('change', e => { currentListId = e.target.value; renderOrder(); });
  ['#orderSearch', '#onlySelected', '#onlyChanged'].forEach(s => $(s).addEventListener('input', renderOrder));

  $('#clearDraft').addEventListener('click', () => {
    if (!Object.keys(S.draft).length) return;
    if (!confirm('Очистить все количества в текущем заказе?')) return;
    S.draft = {}; save(); renderOrder();
  });

  // ---------- оформление ----------
  // деньги в тексте для поставщика: € 1.232,00
  function moneyTxt(n) {
    const [i, d] = (Math.round(n * 100) / 100).toFixed(2).split('.');
    return '€ ' + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d;
  }
  function orderText(order) {
    const L = [];
    // Без шапки (дата, прайс, курс) — по просьбе поставщика. Комментарий — только если есть.
    if (order.note) L.push(`Comment: ${order.note}`);
    // Формат, который попросил поставщик (15.12.2026): бренд с двоеточием, каждый цвет отдельной строкой,
    // «Модель: цвет, EU, € 154,00 × 8 = € 1.232,00»
    const shortModel = (model, group) => {
      const g = String(group || '').trim();
      return g && model.toLowerCase().startsWith(g.toLowerCase() + ' ') ? model.slice(g.length + 1) : model;
    };
    const distTotals = [];
    for (const dist of DISTS) {
      const lines = order.lines.filter(l => l.dist === dist);
      if (!lines.length) continue;
      const t = totalsOf(lines, order.rate);
      distTotals.push(`Total ${dist}: ${t.qty} pcs, ${moneyTxt(t.eur)}`);
      // группы (бренды) в порядке появления, внутри — модели в порядке появления, цвета подряд
      const groups = new Map();
      for (const l of lines) {
        const g = l.group || 'Other';
        if (!groups.has(g)) groups.set(g, new Map());
        const k = l.model + '|' + l.price;
        const m = groups.get(g);
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(l);
      }
      if (L.length) L.push('');
      for (const [g, rows] of groups) {
        L.push(String(g).toUpperCase() + (dist === 'NON EU' ? ' NON EU' : '') + ':');
        for (const items of rows.values()) for (const l of items) {
          const color = l.color ? l.color.toLowerCase() + ', ' : '';
          const instead = l.replaces ? `  (instead of ${l.replaces.model === l.model ? '' : shortModel(l.replaces.model, g) + ' '}${(l.replaces.color || 'no color').toLowerCase()})` : l.added ? '  (added)' : '';
          L.push(`${shortModel(l.model, g)}: ${color}${dist}, ${moneyTxt(l.price)} × ${l.qty} = ${moneyTxt(l.price * l.qty)}${instead}`);
        }
      }
    }
    // итоги — один раз, после разделителя
    L.push('', '------------------------------');
    L.push(...distTotals);
    if (distTotals.length > 1) L.push(`TOTAL: ${order.totalQty} pcs, ${moneyTxt(order.totalEur)}`);
    if (order.changes && order.changes.length) {
      const nm = l => `${l.model} ${l.color || ''}`.trim();
      L.push('', 'CHANGES vs. original order:');
      for (const c of order.changes) {
        if (c.type === 'replaced') L.push(` - ${nm(c.from)} ×${c.from.qty} — not available → replaced with ${c.to.model === c.from.model ? (c.to.color || 'no color') : nm(c.to)} ×${c.to.qty} (${moneyTxt(c.to.price)})`);
        else if (c.type === 'out') L.push(` - ${nm(c.from)} ×${c.from.qty} — not available, removed`);
        else if (c.type === 'added') L.push(` - ${nm(c.to)} ×${c.to.qty} — added (${moneyTxt(c.to.price)})`);
        else if (c.type === 'qty') L.push(` - ${nm(c.from)} — quantity ${c.from.qty} → ${c.toQty}`);
      }
      if (order.originalTotalEur != null) L.push(`Original amount: ${moneyTxt(order.originalTotalEur)} → now ${moneyTxt(order.totalEur)}`);
    }
    return L.join('\n');
  }
  function orderFileName(order) {
    const d = new Date(order.createdAt);
    const pad = n => String(n).padStart(2, '0');
    return `zakaz_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}.txt`;
  }
  function buildOrder(note) {
    const list = currentList();
    const lines = draftLines(list).sort((a, b) => DISTS.indexOf(a.dist) - DISTS.indexOf(b.dist));
    const r = rate();
    const t = totalsOf(lines, r);
    return {
      id: uid(), createdAt: new Date().toISOString(), note: note || '',
      priceListId: list && list.id, priceListDate: list && list.date, supplier: list && list.supplier,
      rate: r, lines: lines.map(({ vk, model, dist, group, color, price, qty }) => ({ vk, model, dist, group, color, price, qty })),
      totalQty: t.qty, totalEur: t.eur, totalCzk: t.czk,
    };
  }

  $('#checkoutBtn').addEventListener('click', () => {
    const list = currentList();
    if (!draftLines(list).length) return;
    const missing = Object.keys(S.draft).length - draftLines(list).length;
    let order = buildOrder('');
    openModal('Checkout', `
      ${missing > 0 ? `<p class="badge up">Warning: ${missing} item(s) from the draft are not in the selected price list and will not be included.</p>` : ''}
      ${!rate() ? '<p class="badge up">EUR rate is not set — the CZK amount will be 0.</p>' : ''}
      <div class="row"><label style="flex:1">Order comment (optional)<input type="text" id="orderNote" style="width:100%"></label></div>
      <textarea id="orderTextArea" readonly></textarea>
      <div class="row">
        <button class="primary" id="saveOrderBtn">Save order</button>
        <button id="copyOrderBtn">Copy text</button>
        <button id="dlOrderBtn">Download .txt</button>
      </div>`);
    const refresh = () => { order = buildOrder($('#orderNote').value.trim()); $('#orderTextArea').value = orderText(order); };
    refresh();
    $('#orderNote').addEventListener('input', refresh);
    $('#copyOrderBtn').onclick = () => copy($('#orderTextArea').value);
    $('#dlOrderBtn').onclick = () => download(orderFileName(order), $('#orderTextArea').value);
    $('#saveOrderBtn').onclick = () => {
      refresh();
      S.orders.push(order);
      playSound('order');
      S.draft = {};
      save();
      $('#saveOrderBtn').disabled = true;
      $('#saveOrderBtn').textContent = '✓ Order saved';
      $('#orderNote').disabled = true;
      toast('Заказ сохранён в «Мои заказы»');
      renderOrder();
      const b = document.createElement('button');
      b.textContent = 'Нет в наличии / замены';
      b.title = 'Если поставщик ответил, что чего-то нет — отметьте и выберите замену';
      b.onclick = () => openAdjust(order.id);
      $('#saveOrderBtn').after(b);
    };
  });

  // ---------- модалка ----------
  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modal').classList.remove('wide'); ADJ = null; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  // ---------- вкладка «Прайсы» ----------
  let previewRows = null; // [{model,color,dist,price,group}]
  let editingId = null;

  function renderPreview(skipped) {
    const box = $('#preview');
    if (!previewRows) { box.innerHTML = ''; return; }
    const base = editingId ? listById(editingId) : null;
    const counts = { up: 0, down: 0, new: 0 };
    const rowsHtml = previewRows.map((r, i) => {
      const ch = previewChange(r, base);
      if (ch && ch.isNew) counts.new++; else if (ch && ch.diff > 0) counts.up++; else if (ch && ch.diff < 0) counts.down++;
      return `<tr class="${distClass(r.dist)}" data-i="${i}">
        <td><input data-f="group" value="${esc(r.group)}"></td>
        <td><input data-f="model" value="${esc(r.model)}"></td>
        <td><input data-f="color" value="${esc(r.color)}"></td>
        <td><select data-f="dist">${DISTS.map(d => `<option ${d === r.dist ? 'selected' : ''}>${d}</option>`).join('')}</select></td>
        <td class="num"><input class="price-in" data-f="price" type="number" step="0.01" value="${r.price}"></td>
        <td>${badge(ch)}</td>
        <td><button class="ghost small danger" data-del="${i}" title="Удалить строку">✕</button></td>
      </tr>`;
    }).join('');
    box.innerHTML = `
      <div class="row"><b>Распознано: ${previewRows.length} поз.</b>
        <span class="badge eu">EU: ${previewRows.filter(r => r.dist === 'EU').length}</span>
        <span class="badge noneu">NON EU: ${previewRows.filter(r => r.dist === 'NON EU').length}</span>
        ${counts.up ? `<span class="badge up">подорожало: ${counts.up}</span>` : ''}
        ${counts.down ? `<span class="badge down">подешевело: ${counts.down}</span>` : ''}
        ${counts.new ? `<span class="badge new">новых: ${counts.new}</span>` : ''}
      </div>
      ${skipped && skipped.length ? `<div class="skipped"><b>Не распознаны строки (${skipped.length}) — проверьте, если там были товары:</b><code>${esc(skipped.join('\n'))}</code></div>` : ''}
      <p class="muted small">Проверьте таблицу — любую ячейку можно поправить. Затем сохраните прайс.</p>
      <div style="max-height:480px;overflow:auto"><table class="tbl"><thead><tr><th style="width:110px">Бренд/группа</th><th>Модель</th><th style="width:150px">Цвет</th><th style="width:100px">Дистриб.</th><th class="num" style="width:100px">Цена €</th><th style="width:110px">Изменение</th><th style="width:40px"></th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
      <div class="row"><button id="addRowBtn">+ строка</button><button id="savePlBtn" class="primary">${editingId ? 'Сохранить изменения прайса' : 'Сохранить прайс'}</button></div>`;
  }
  function previewChange(r, editingList) {
    // для нового прайса — сравниваем со всеми сохранёнными; при редактировании — с прайсами до него
    if (editingList) return priceChange(editingList, r.model, r.dist, r.color, r.price);
    const lists = sortedLists().reverse();
    if (!lists.length) return null;
    const vk = P.variantKey(r.model, r.dist, r.color);
    for (const l of lists) { const i = idx(l); if (i.v.has(vk)) return { prev: i.v.get(vk), diff: round2(r.price - i.v.get(vk)), date: l.date }; }
    return { isNew: true };
  }

  $('#parseBtn').addEventListener('click', () => {
    const text = $('#plText').value;
    if (!text.trim()) { toast('Вставьте текст прайса'); return; }
    const res = P.parsePriceList(text);
    previewRows = res.rows.map(({ model, color, dist, price, group }) => ({ model, color, dist, price, group }));
    $('#parseInfo').textContent = '';
    renderPreview(res.skipped);
    if (!res.rows.length) $('#parseInfo').textContent = 'Не удалось распознать ни одной позиции';
  });
  $('#plFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#plText').value = await f.text();
    e.target.value = '';
    $('#parseBtn').click();
  });
  $('#preview').addEventListener('input', e => {
    const f = e.target.dataset.f; if (!f) return;
    const i = Number(e.target.closest('tr').dataset.i);
    previewRows[i][f] = f === 'price' ? P.parseNumber(e.target.value) || 0 : e.target.value;
    if (f === 'dist') e.target.closest('tr').className = distClass(e.target.value);
  });
  $('#preview').addEventListener('change', e => { if (e.target.dataset.f === 'price' || e.target.dataset.f === 'dist') renderPreview(); });
  $('#preview').addEventListener('click', e => {
    if (e.target.dataset.del != null) { previewRows.splice(Number(e.target.dataset.del), 1); renderPreview(); return; }
    if (e.target.id === 'addRowBtn') { previewRows.push({ model: '', color: '', dist: 'EU', price: 0, group: '' }); renderPreview(); return; }
    if (e.target.id === 'savePlBtn') savePriceList();
  });

  function rowsToItems(rows) {
    const map = new Map();
    for (const r of rows) {
      const model = String(r.model || '').trim();
      if (!model || !(r.price > 0)) continue;
      const key = model + '|' + r.dist;
      if (!map.has(key)) map.set(key, { id: uid(), model, dist: r.dist, group: String(r.group || '').trim() || 'Другое', variants: [] });
      const it = map.get(key);
      const color = String(r.color || '').trim();
      const ex = it.variants.find(v => P.variantKey(model, r.dist, v.color) === P.variantKey(model, r.dist, color));
      if (ex) ex.price = round2(r.price); else it.variants.push({ color, price: round2(r.price) });
    }
    return [...map.values()];
  }
  function savePriceList() {
    const items = rowsToItems(previewRows);
    if (!items.length) { toast('Нет позиций с моделью и ценой'); return; }
    const date = $('#plDate').value || today();
    const supplier = $('#plSupplier').value.trim();
    if (editingId) {
      const l = listById(editingId);
      Object.assign(l, { date, supplier, items, updatedAt: new Date().toISOString() });
      toast('Прайс обновлён');
    } else {
      const l = { id: uid(), date, supplier, createdAt: new Date().toISOString(), items };
      S.priceLists.push(l);
      currentListId = l.id;
      toast('Прайс сохранён');
    }
    S.supplier = supplier;
    _idxCache.clear();
    save();
    resetImport();
    renderLists();
  }
  function resetImport() {
    previewRows = null; editingId = null;
    $('#plText').value = '';
    $('#preview').innerHTML = '';
    $('#importTitle').textContent = 'Загрузить новый прайс';
    $('#cancelEditBtn').classList.add('hidden');
    $('#plDate').value = today();
    $('#plSupplier').value = S.supplier || '';
  }
  $('#cancelEditBtn').addEventListener('click', resetImport);

  function renderLists() {
    const lists = sortedLists().reverse();
    $('#listsTable').innerHTML = lists.length ? `<table class="tbl"><thead><tr><th>Дата</th><th>Поставщик</th><th class="num">Позиций</th><th class="num">EU</th><th class="num">NON EU</th><th>Изменения к предыдущему</th><th></th></tr></thead><tbody>
      ${lists.map(l => {
        let up = 0, down = 0, nw = 0;
        for (const it of l.items) for (const va of it.variants) {
          const ch = priceChange(l, it.model, it.dist, va.color, va.price);
          if (!ch) continue; if (ch.isNew) nw++; else if (ch.diff > 0) up++; else if (ch.diff < 0) down++;
        }
        const n = d => l.items.filter(i => i.dist === d).reduce((s, i) => s + i.variants.length, 0);
        return `<tr><td>${fmtDate(l.date)}</td><td>${esc(l.supplier)}</td><td class="num">${countVariants(l)}</td><td class="num">${n('EU')}</td><td class="num">${n('NON EU')}</td>
          <td>${up ? `<span class="badge up">▲ ${up}</span>` : ''}${down ? `<span class="badge down">▼ ${down}</span>` : ''}${nw ? `<span class="badge new">новых ${nw}</span>` : ''}${!up && !down && !nw ? '<span class="muted small">—</span>' : ''}</td>
          <td style="white-space:nowrap"><button class="small" data-open="${l.id}">Заказать</button> <button class="small" data-edit="${l.id}">Править</button> <button class="small ghost danger" data-delpl="${l.id}">Удалить</button></td></tr>`;
      }).join('')}</tbody></table>` : '<p class="muted">Пока нет сохранённых прайсов.</p>';
  }
  $('#listsTable').addEventListener('click', e => {
    const t = e.target;
    if (t.dataset.open) { currentListId = t.dataset.open; switchTab('order'); }
    if (t.dataset.edit) {
      const l = listById(t.dataset.edit);
      editingId = l.id;
      previewRows = [];
      for (const it of l.items) for (const va of it.variants) previewRows.push({ model: it.model, color: va.color, dist: it.dist, price: va.price, group: it.group });
      $('#plDate').value = l.date; $('#plSupplier').value = l.supplier || '';
      $('#importTitle').textContent = `Редактирование прайса от ${fmtDate(l.date)}`;
      $('#cancelEditBtn').classList.remove('hidden');
      renderPreview();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (t.dataset.delpl) {
      const l = listById(t.dataset.delpl);
      if (!confirm(`Удалить прайс от ${fmtDate(l.date)}? Его цены пропадут из истории. Сохранённые заказы останутся.`)) return;
      S.priceLists = S.priceLists.filter(x => x.id !== l.id);
      _idxCache.clear(); save(); renderLists();
    }
  });

  // ---------- вкладка «История цен» ----------
  function renderHistory() {
    const lists = sortedLists();
    const body = $('#histBody');
    if (!lists.length) { body.innerHTML = '<div class="empty">Нет прайсов — история появится после загрузки первого.</div>'; return; }
    const q = $('#histSearch').value.trim().toLowerCase();
    const fd = $('#histDist').value;
    const onlyCh = $('#histChanged').checked;
    // variantKey → {model, dist, color, group, points:[{date, price}]}
    const map = new Map();
    for (const l of lists) for (const it of l.items) for (const va of it.variants) {
      const vk = P.variantKey(it.model, it.dist, va.color);
      if (!map.has(vk)) map.set(vk, { model: it.model, dist: it.dist, color: va.color, group: it.group, points: [] });
      const e = map.get(vk);
      e.model = it.model; e.color = va.color; e.group = it.group; // последнее написание
      const last = e.points[e.points.length - 1];
      if (last && last.listId === l.id) continue;
      e.points.push({ date: l.date, price: va.price, listId: l.id });
    }
    const latest = lists[lists.length - 1];
    let rows = [...map.values()].filter(e => {
      if (fd && e.dist !== fd) return false;
      if (q && !(e.model + ' ' + e.color + ' ' + e.group).toLowerCase().includes(q)) return false;
      if (onlyCh && new Set(e.points.map(p => p.price)).size < 2) return false;
      return true;
    });
    rows.sort((a, b) => DISTS.indexOf(a.dist) - DISTS.indexOf(b.dist) || (a.group || '').localeCompare(b.group || '') || a.model.localeCompare(b.model, undefined, { numeric: true }) || a.color.localeCompare(b.color));
    if (!rows.length) { body.innerHTML = `<div class="empty">${onlyCh ? 'Цены пока не менялись (или нет совпадений). Снимите галочку «только где цена менялась», чтобы увидеть всё.' : 'Ничего не найдено'}</div>`; return; }
    body.innerHTML = `<table class="tbl"><thead><tr><th>Дистриб.</th><th>Модель</th><th>Цвет</th><th class="num">Сейчас</th><th>Последнее изменение</th><th>История (дата прайса → цена)</th></tr></thead><tbody>
      ${rows.map(e => {
        const pts = e.points;
        const cur = pts[pts.length - 1];
        const inLatest = cur.listId === latest.id;
        let lastCh = null;
        for (let i = pts.length - 1; i > 0; i--) if (pts[i].price !== pts[i - 1].price) { lastCh = { prev: pts[i - 1].price, diff: round2(pts[i].price - pts[i - 1].price), date: pts[i - 1].date, at: pts[i].date }; break; }
        const chain = pts.map((p, i) => {
          const d = i ? p.price - pts[i - 1].price : 0;
          return `<span class="p" style="color:${d > 0 ? 'var(--up)' : d < 0 ? 'var(--down)' : 'inherit'}" title="${fmtDate(p.date)}">${fmtDate(p.date).slice(0, 5)}: <b>${fmtEur(p.price)}</b></span>`;
        }).join('<span class="arrow">→</span>');
        return `<tr class="${distClass(e.dist)}"><td><span class="badge ${distClass(e.dist)}">${e.dist}</span></td><td>${esc(e.model)}</td><td>${esc(e.color || '—')}</td>
          <td class="num"><b>${fmtEur(cur.price)}</b>${inLatest ? '' : `<div class="muted small">нет в последнем прайсе</div>`}</td>
          <td>${lastCh ? badge(lastCh) + ` <span class="muted small">${fmtDate(lastCh.at)}</span>` : '<span class="muted small">без изменений</span>'}</td>
          <td class="hist-chain">${chain}</td></tr>`;
      }).join('')}</tbody></table>`;
  }
  ['#histSearch', '#histDist', '#histChanged'].forEach(s => $(s).addEventListener('input', renderHistory));

  // ---------- вкладка «Мои заказы» ----------
  function renderOrders() {
    const body = $('#ordersBody');
    const orders = S.orders.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (!orders.length) { body.innerHTML = '<div class="empty">Заказов пока нет. Оформите первый на вкладке «Заказ».</div>'; return; }
    body.innerHTML = orders.map(o => {
      const eu = o.lines.filter(l => l.dist === 'EU').reduce((s, l) => s + l.qty, 0);
      const ne = o.lines.filter(l => l.dist === 'NON EU').reduce((s, l) => s + l.qty, 0);
      return `<div class="order-card">
        <div class="meta"><b>${fmtDateTime(o.createdAt)}</b> ${o.note ? '· ' + esc(o.note) : ''} ${changesBadge(o)}<br>
          <span class="muted small">Прайс ${esc(o.supplier || '')} от ${fmtDate(o.priceListDate)} · курс ${o.rate} · ${o.lines.length} поз.</span>
          ${eu ? `<span class="badge eu">EU ${eu} шт</span>` : ''}${ne ? `<span class="badge noneu">NON EU ${ne} шт</span>` : ''}</div>
        <div class="sums"><b>${o.totalQty} шт</b><br><b>${fmtEur(o.totalEur)}</b> · ${fmtCzk(o.totalCzk)}${o.originalTotalEur != null && o.originalTotalEur !== o.totalEur ? `<div class="muted small">было ${fmtEur(o.originalTotalEur)}</div>` : ''}</div>
        <div class="btns">
          <button class="small" data-view="${o.id}">Открыть</button>
          <button class="small" data-dl="${o.id}">.txt</button>
          <button class="small primary" data-adjust="${o.id}" title="Поставщик ответил, что чего-то нет — отметить и заменить">Нет в наличии / замены</button>
          <button class="small" data-addph="${o.id}" title="Дозаказать телефон к уже отправленному заказу">+ Добавить телефон</button>
          <button class="small" data-repeat="${o.id}" title="Загрузить количества в калькулятор по текущим ценам">Повторить</button>
          <button class="small ghost danger" data-delo="${o.id}">Удалить</button>
        </div></div>`;
    }).join('');
  }
  $('#ordersBody').addEventListener('click', e => {
    const t = e.target;
    const o = S.orders.find(x => x.id === (t.dataset.view || t.dataset.dl || t.dataset.repeat || t.dataset.delo || t.dataset.adjust || t.dataset.addph));
    if (!o) return;
    if (t.dataset.adjust) { openAdjust(o.id); return; }
    if (t.dataset.addph) { openAdjust(o.id, true); return; }
    if (t.dataset.view) {
      openModal(`Заказ от ${fmtDateTime(o.createdAt)}`, `<textarea readonly>${esc(orderText(o))}</textarea>
        <div class="row"><button id="mCopy">Копировать текст</button><button id="mDl">Скачать .txt</button></div>`);
      $('#mCopy').onclick = () => copy(orderText(o));
      $('#mDl').onclick = () => download(orderFileName(o), orderText(o));
    }
    if (t.dataset.dl) download(orderFileName(o), orderText(o));
    if (t.dataset.repeat) {
      if (Object.keys(S.draft).length && !confirm('В калькуляторе уже есть позиции. Заменить их позициями этого заказа?')) return;
      S.draft = {};
      for (const l of o.lines) S.draft[l.vk || P.variantKey(l.model, l.dist, l.color)] = l.qty;
      save();
      currentListId = (latestList() || {}).id;
      switchTab('order');
      const missing = Object.keys(S.draft).length - draftLines(currentList()).length;
      toast(missing > 0 ? `Загружено. ${missing} поз. нет в последнем прайсе` : 'Позиции загружены по текущим ценам');
    }
    if (t.dataset.delo) {
      if (!confirm('Удалить этот заказ из истории?')) return;
      S.orders = S.orders.filter(x => x.id !== o.id); save(); renderOrders();
    }
  });

  // ---------- нет в наличии / замены ----------
  let ADJ = null; // { order, list, rows: [{ line, status:'ok'|'out', qty, repl:{line,qty}|null, open, q }] }
  const lineName = l => `${l.model} ${l.color || ''}`.trim();
  const baseModel = m => P.modelKey(String(m).replace(/\([^)]*\)/g, ' ').replace(/\b\d+\s*\/\s*\d+\s*(gb|tb)?\b|\b\d+\s*(gb|tb)\b/gi, ' '));

  function changesBadge(o) {
    if (!o.changes || !o.changes.length) return '';
    const r = o.changes.filter(c => c.type === 'replaced').length;
    const x = o.changes.filter(c => c.type === 'out').length;
    const q = o.changes.filter(c => c.type === 'qty').length;
    const a = o.changes.filter(c => c.type === 'added').length;
    return `<span class="badge new">изменён${r ? ` · замен ${r}` : ''}${x ? ` · убрано ${x}` : ''}${q ? ` · кол-во ${q}` : ''}${a ? ` · добавлено ${a}` : ''}</span>`;
  }
  function listVariants(list) {
    const out = [];
    if (!list) return out;
    for (const it of list.items) for (const va of it.variants)
      out.push({ vk: P.variantKey(it.model, it.dist, va.color), model: it.model, dist: it.dist, group: it.group, color: va.color, price: va.price });
    return out;
  }

  function openAdjust(orderId, addOpen) {
    const o = S.orders.find(x => x.id === orderId);
    if (!o) return;
    const base = o.originalLines || o.lines;
    const saved = o.adjust || [];
    ADJ = {
      order: o,
      list: listById(o.priceListId) || latestList(),
      rows: base.map((line, i) => {
        const sv = saved[i] || {};
        return { line, status: sv.status || 'ok', qty: sv.qty != null ? sv.qty : line.qty, repl: sv.repl || null, open: false, q: '' };
      }),
      // дозаказанные телефоны (без замены): [{ line, qty }]
      added: (o.added || []).map(a => ({ line: Object.assign({}, a.line), qty: a.qty })),
      addOpen: !!addOpen, addQ: '',
    };
    openModal(`Нет в наличии / замены / добавить — заказ от ${fmtDateTime(o.createdAt)}`, '<div id="adjRoot"></div>');
    $('#modal').classList.add('wide');
    renderAdjust();
    if (addOpen) { const el = $('#adjAddSec'); if (el) el.scrollIntoView({ block: 'start' }); }
  }

  function adjTotals() {
    let qty = 0, eur = 0;
    for (const r of ADJ.rows) {
      if (r.status === 'ok') { qty += r.qty; eur += r.qty * r.line.price; }
      else if (r.repl) { qty += r.repl.qty; eur += r.repl.qty * r.repl.line.price; }
    }
    for (const a of ADJ.added) { qty += a.qty; eur += a.qty * a.line.price; }
    const orig = ADJ.rows.reduce((s, r) => s + r.line.qty * r.line.price, 0);
    return { qty, eur: round2(eur), orig: round2(orig) };
  }
  const diffHtml = d => d ? `<span class="badge ${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${fmtEur(Math.abs(d))}</span>` : '';

  function optionBtn(i, v, refPrice) {
    return `<button class="opt" data-pick="${i}" data-pvk="${esc(v.vk)}">
      ${colorCss(v.color) ? `<span class="dot" style="background:${colorCss(v.color)}"></span>` : ''}
      <span>${esc(v.label || v.color || '—')}</span> <b>${fmtEur(v.price)}</b>${refPrice == null ? '' : diffHtml(round2(v.price - refPrice))}
      ${v.showDist ? `<span class="badge ${distClass(v.dist)}">${v.dist}</span>` : ''}</button>`;
  }
  function pickerHtml(i) {
    const r = ADJ.rows[i];
    const all = listVariants(ADJ.list);
    const outVks = new Set(ADJ.rows.filter(x => x.status === 'out').map(x => x.line.vk));
    const avail = all.filter(v => !outVks.has(v.vk));
    const sameModel = avail.filter(v => v.model === r.line.model && v.dist === r.line.dist);
    const bm = baseModel(r.line.model);
    const similar = avail.filter(v => v.model !== r.line.model && v.dist === r.line.dist && baseModel(v.model) === bm)
      .map(v => Object.assign({}, v, { label: `${v.model} · ${v.color || '—'}` }));
    let html = `<div class="picker">`;
    html += `<div class="picker-sec"><div class="picker-title">Этот же телефон — другой цвет</div>${sameModel.length ? sameModel.map(v => optionBtn(i, v, r.line.price)).join('') : '<span class="muted small">других цветов в прайсе нет</span>'}</div>`;
    if (similar.length) html += `<div class="picker-sec"><div class="picker-title">Та же модель — другая память / версия</div>${similar.map(v => optionBtn(i, v, r.line.price)).join('')}</div>`;
    html += `<div class="picker-sec"><div class="picker-title">Весь прайс${ADJ.list ? ` от ${fmtDate(ADJ.list.date)}` : ''} — нажмите на нужный цвет</div>
      <input type="search" class="picker-search" data-search="${i}" placeholder="фильтр (необязательно): A27, S26 256, Redmi…" value="${esc(r.q)}">
      <div id="adjRes-${i}" class="picker-res">${searchResults(i)}</div></div>`;
    html += `</div>`;
    return html;
  }
  // i — индекс строки заказа (выбор замены) или 'add' (дозаказ телефона)
  const pickCtx = i => i === 'add' ? { q: ADJ.addQ, line: null } : ADJ.rows[i];
  function searchResults(i) {
    const r = pickCtx(i);
    const words = r.q.toLowerCase().split(/\s+/).filter(Boolean);
    const outVks = new Set(ADJ.rows.filter(x => x.status === 'out').map(x => x.line.vk));
    const res = listVariants(ADJ.list).filter(v => !outVks.has(v.vk) &&
      words.every(w => (v.model + ' ' + v.color + ' ' + v.group + ' ' + v.dist).toLowerCase().includes(w)));
    if (!res.length) return '<span class="muted small">ничего не найдено</span>';
    // весь прайс: EU / NON EU → бренд → модель → кнопки цветов
    let html = '';
    const order = r.line ? [r.line.dist].concat(DISTS.filter(d => d !== r.line.dist)) : DISTS;
    for (const dist of order) {
      const inDist = res.filter(v => v.dist === dist);
      if (!inDist.length) continue;
      html += `<div class="pl-dist ${distClass(dist)}">${dist}</div>`;
      const groups = new Map();
      for (const v of inDist) {
        const g = v.group || 'Другое';
        if (!groups.has(g)) groups.set(g, new Map());
        const models = groups.get(g);
        if (!models.has(v.model)) models.set(v.model, []);
        models.get(v.model).push(v);
      }
      for (const [g, models] of groups) {
        html += `<div class="pl-group">${esc(g)}</div>`;
        for (const [model, vs] of models) {
          const same = r.line && model === r.line.model && dist === r.line.dist;
          html += `<div class="pl-model${same ? ' same' : ''}"><div class="pl-name">${esc(model)}</div><div>${vs.map(v => optionBtn(i, v, r.line ? r.line.price : null)).join('')}</div></div>`;
        }
      }
    }
    return html;
  }

  function renderAdjust() {
    const root = $('#adjRoot'); if (!root || !ADJ) return;
    const t = adjTotals();
    let html = `<p class="muted">Отметьте позиции, которых нет у поставщика, и выберите замену. Если есть не всё количество — просто уменьшите число. Чтобы дозаказать телефон без замены — «+ Добавить телефон» внизу. Потом нажмите «Сохранить» и отправьте поставщику обновлённый текст.</p>`;
    let lastDist = null;
    ADJ.rows.forEach((r, i) => {
      if (r.line.dist !== lastDist) { html += `<div class="adj-dist ${distClass(r.line.dist)}">${r.line.dist}</div>`; lastDist = r.line.dist; }
      const css = colorCss(r.line.color);
      const dot = css ? `<span class="dot" style="background:${css}"></span>` : '';
      if (r.status === 'ok') {
        html += `<div class="adj-row ${r.qty !== r.line.qty ? 'changed' : ''}">
          <div class="adj-name">${esc(r.line.model)} <span class="adj-color">${dot}${esc(r.line.color || '—')}</span>${r.qty !== r.line.qty ? `<div class="muted small">было ${r.line.qty} шт</div>` : ''}</div>
          <div class="adj-price">${fmtEur(r.line.price)}</div>
          <div class="stepper"><button data-aq="${i}" data-d="-1">−</button><input type="number" min="0" value="${r.qty}" data-aqi="${i}"><button data-aq="${i}" data-d="1">+</button></div>
          <div class="adj-sum">${fmtEur(r.qty * r.line.price)}</div>
          <div class="adj-act"><button class="danger" data-out="${i}">✕ Нет в наличии</button></div>
        </div>`;
      } else {
        html += `<div class="adj-row out">
          <div class="adj-name"><s>${esc(r.line.model)} <span class="adj-color">${dot}${esc(r.line.color || '—')}</span></s> <span class="badge up">нет в наличии</span></div>
          <div class="adj-price"><s>${fmtEur(r.line.price)}</s></div>
          <div class="muted small" style="text-align:right">${r.line.qty} шт</div>
          <div class="adj-sum"><s>${fmtEur(r.line.qty * r.line.price)}</s></div>
          <div class="adj-act"><button data-back="${i}" title="Всё-таки есть">↩ Вернуть</button></div>
        </div>`;
        if (r.repl) {
          const rc = colorCss(r.repl.line.color);
          html += `<div class="adj-row repl">
            <div class="adj-name">↳ Замена: ${r.repl.line.model === r.line.model ? '' : esc(r.repl.line.model) + ' '}<span class="adj-color">${rc ? `<span class="dot" style="background:${rc}"></span>` : ''}${esc(r.repl.line.color || '—')}</span>
              ${r.repl.line.dist !== r.line.dist ? `<span class="badge ${distClass(r.repl.line.dist)}">${r.repl.line.dist}</span>` : ''}</div>
            <div class="adj-price">${fmtEur(r.repl.line.price)} ${diffHtml(round2(r.repl.line.price - r.line.price))}</div>
            <div class="stepper"><button data-rq="${i}" data-d="-1">−</button><input type="number" min="0" value="${r.repl.qty}" data-rqi="${i}"><button data-rq="${i}" data-d="1">+</button></div>
            <div class="adj-sum">${fmtEur(r.repl.qty * r.repl.line.price)}</div>
            <div class="adj-act"><button data-toggle="${i}">${r.open ? 'Скрыть' : 'Другая замена'}</button> <button class="ghost" data-norepl="${i}" title="Убрать без замены">✕</button></div>
          </div>`;
        } else {
          html += `<div class="adj-row repl empty-repl">
            <div class="adj-name">↳ <span class="muted">без замены — позиция будет убрана из заказа</span></div>
            <div></div><div></div><div></div>
            <div class="adj-act"><button class="primary" data-toggle="${i}">${r.open ? 'Скрыть' : 'Выбрать замену'}</button></div>
          </div>`;
        }
        if (r.open) html += pickerHtml(i);
      }
    });
    // дозаказ: телефоны, добавленные к заказу без замены
    html += `<div id="adjAddSec"></div>`;
    if (ADJ.added.length) {
      html += `<div class="adj-dist added">Добавлено к заказу</div>`;
      ADJ.added.forEach((a, k) => {
        const ac = colorCss(a.line.color);
        html += `<div class="adj-row added">
          <div class="adj-name">+ ${esc(a.line.model)} <span class="adj-color">${ac ? `<span class="dot" style="background:${ac}"></span>` : ''}${esc(a.line.color || '—')}</span>
            <span class="badge ${distClass(a.line.dist)}">${a.line.dist}</span></div>
          <div class="adj-price">${fmtEur(a.line.price)}</div>
          <div class="stepper"><button data-xq="${k}" data-d="-1">−</button><input type="number" min="0" value="${a.qty}" data-xqi="${k}"><button data-xq="${k}" data-d="1">+</button></div>
          <div class="adj-sum">${fmtEur(a.qty * a.line.price)}</div>
          <div class="adj-act"><button class="ghost" data-xdel="${k}" title="Не добавлять">✕</button></div>
        </div>`;
      });
    }
    html += `<div class="adj-addbar"><button class="${ADJ.addOpen ? '' : 'primary'}" data-addtoggle>${ADJ.addOpen ? 'Скрыть прайс' : '+ Добавить телефон'}</button></div>`;
    if (ADJ.addOpen) html += `<div class="picker add-picker"><div class="picker-sec"><div class="picker-title">Добавить к заказу — весь прайс${ADJ.list ? ` от ${fmtDate(ADJ.list.date)}` : ''}, нажмите на нужный цвет</div>
      <input type="search" class="picker-search" data-search="add" placeholder="фильтр (необязательно): A27, S26 256, Redmi…" value="${esc(ADJ.addQ)}">
      <div id="adjRes-add" class="picker-res">${searchResults('add')}</div></div></div>`;
    const d = round2(t.eur - t.orig);
    html += `<div class="adj-total">
      <div>Было: <b>${fmtEur(t.orig)}</b> → Стало: <b>${fmtEur(t.eur)}</b> ${diffHtml(d)} · <b>${t.qty}</b> шт · ≈ ${fmtCzk(t.eur * ADJ.order.rate)}</div>
      <div class="row" style="margin:0"><button class="ghost" data-close>Отмена</button><button class="primary" id="adjSave">Сохранить изменения</button></div>
    </div>`;
    root.innerHTML = html;
  }

  function findVariant(vk) { return listVariants(ADJ.list).find(v => v.vk === vk); }

  $('#modalBody').addEventListener('click', e => {
    if (!ADJ || !$('#adjRoot')) return;
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    const row = i => ADJ.rows[Number(i)];
    if (d.aq != null) { const r = row(d.aq); r.qty = Math.max(0, r.qty + Number(d.d)); }
    else if (d.rq != null) { const r = row(d.rq); r.repl.qty = Math.max(0, r.repl.qty + Number(d.d)); }
    else if (d.out != null) { const r = row(d.out); r.status = 'out'; r.open = !r.repl; }
    else if (d.back != null) { const r = row(d.back); r.status = 'ok'; r.repl = null; r.open = false; }
    else if (d.toggle != null) { const r = row(d.toggle); r.open = !r.open; }
    else if (d.norepl != null) { const r = row(d.norepl); r.repl = null; r.open = false; }
    else if (d.xq != null) { const a = ADJ.added[Number(d.xq)]; a.qty = Math.max(0, a.qty + Number(d.d)); if (!a.qty) ADJ.added.splice(Number(d.xq), 1); }
    else if (d.xdel != null) { ADJ.added.splice(Number(d.xdel), 1); }
    else if (d.addtoggle != null) { ADJ.addOpen = !ADJ.addOpen; ADJ.addQ = ''; }
    else if (d.pick === 'add') {
      const v = findVariant(d.pvk); if (!v) return;
      const ex = ADJ.added.find(a => a.line.vk === v.vk);
      if (ex) ex.qty += 1;
      else ADJ.added.push({ line: { vk: v.vk, model: v.model, dist: v.dist, group: v.group, color: v.color, price: v.price }, qty: 1 });
      ADJ.addOpen = false; ADJ.addQ = '';
      toast(`Добавлено: ${lineName(v)}`);
    }
    else if (d.pick != null) {
      const r = row(d.pick);
      const v = findVariant(d.pvk); if (!v) return;
      r.repl = { line: { vk: v.vk, model: v.model, dist: v.dist, group: v.group, color: v.color, price: v.price }, qty: r.repl ? r.repl.qty : r.line.qty };
      r.open = false; r.q = '';
    }
    else if (b.id === 'adjSave') { saveAdjust(); return; }
    else return;
    renderAdjust();
  });
  $('#modalBody').addEventListener('input', e => {
    if (!ADJ || !$('#adjRoot')) return;
    const d = e.target.dataset;
    if (d.search === 'add') { ADJ.addQ = e.target.value; $('#adjRes-add').innerHTML = searchResults('add'); return; }
    if (d.search != null) { const i = Number(d.search); ADJ.rows[i].q = e.target.value; $('#adjRes-' + i).innerHTML = searchResults(i); return; }
  });
  $('#modalBody').addEventListener('change', e => {
    if (!ADJ || !$('#adjRoot')) return;
    const d = e.target.dataset;
    const v = Math.max(0, Math.floor(Number(e.target.value) || 0));
    if (d.aqi != null) { ADJ.rows[Number(d.aqi)].qty = v; renderAdjust(); }
    if (d.rqi != null) { ADJ.rows[Number(d.rqi)].repl.qty = v; renderAdjust(); }
    if (d.xqi != null) { const k = Number(d.xqi); if (v) ADJ.added[k].qty = v; else ADJ.added.splice(k, 1); renderAdjust(); }
  });

  function saveAdjust() {
    const o = ADJ.order;
    const changes = [];
    const finalMap = new Map();
    const add = (line, qty, replaces, added) => {
      if (!qty) return;
      const ex = finalMap.get(line.vk);
      if (ex) { ex.qty += qty; if (replaces && !ex.replaces) ex.replaces = replaces; }
      else finalMap.set(line.vk, Object.assign({}, line, { qty }, replaces ? { replaces } : {}, added ? { added: true } : {}));
    };
    for (const r of ADJ.rows) {
      const from = Object.assign({}, r.line);
      if (r.status === 'ok') {
        add(r.line, r.qty);
        if (r.qty !== r.line.qty) changes.push(r.qty ? { type: 'qty', from, toQty: r.qty } : { type: 'out', from });
      } else if (r.repl && r.repl.qty > 0) {
        add(r.repl.line, r.repl.qty, { model: r.line.model, color: r.line.color });
        changes.push({ type: 'replaced', from, to: Object.assign({}, r.repl.line, { qty: r.repl.qty }) });
      } else {
        changes.push({ type: 'out', from });
      }
    }
    const added = ADJ.added.filter(a => a.qty > 0);
    for (const a of added) {
      add(a.line, a.qty, null, true);
      changes.push({ type: 'added', to: Object.assign({}, a.line, { qty: a.qty }) });
    }
    const lines = [...finalMap.values()].sort((a, b) => DISTS.indexOf(a.dist) - DISTS.indexOf(b.dist));
    if (!o.originalLines) { o.originalLines = o.lines.map(l => Object.assign({}, l)); o.originalTotalEur = o.totalEur; }
    o.adjust = ADJ.rows.map(r => ({ status: r.status, qty: r.qty, repl: r.repl }));
    o.added = added.map(a => ({ line: a.line, qty: a.qty }));
    o.lines = lines;
    o.changes = changes;
    const t = totalsOf(lines, o.rate);
    Object.assign(o, { totalQty: t.qty, totalEur: t.eur, totalCzk: t.czk, revisedAt: changes.length ? new Date().toISOString() : null });
    save();
    toast(changes.length ? 'Изменения сохранены' : 'Изменений нет');
    // сразу показать обновлённый текст для отправки поставщику
    ADJ = null;
    $('#modal').classList.remove('wide');
    openModal(`Обновлённый заказ`, `<textarea readonly>${esc(orderText(o))}</textarea>
      <div class="row"><button class="primary" id="mCopy">Копировать текст</button><button id="mDl">Скачать .txt</button><button id="mAgain">← Вернуться к заменам</button></div>`);
    $('#mCopy').onclick = () => copy(orderText(o));
    $('#mDl').onclick = () => download(orderFileName(o), orderText(o));
    $('#mAgain').onclick = () => openAdjust(o.id);
    if ($('#tab-orders').classList.contains('active')) renderOrders();
  }

  // ---------- курс ----------
  $('#rate').value = S.rate || '';
  const renderRateDate = () => { $('#rateDate').textContent = S.rateDate ? `(от ${fmtDate(S.rateDate)})` : ''; };
  renderRateDate();
  $('#rate').addEventListener('change', e => {
    const v = P.parseNumber(e.target.value);
    S.rate = v > 0 ? v : 0; S.rateDate = today(); save(); renderRateDate();
    if ($('#tab-order').classList.contains('active')) renderOrder(); else updateTotals();
  });

  // ---------- резервная копия ----------
  $('#exportBtn').addEventListener('click', () => download(`kalkulator-backup_${today()}.json`, JSON.stringify(S, null, 2), 'application/json'));
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    e.target.value = '';
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.priceLists) || !Array.isArray(data.orders)) throw new Error('это не резервная копия калькулятора');
      if (!confirm(`Восстановить копию? Прайсов: ${data.priceLists.length}, заказов: ${data.orders.length}. Текущие данные будут заменены.`)) return;
      S = Object.assign(defaults(), data); _idxCache.clear(); save();
      $('#rate').value = S.rate || ''; renderRateDate();
      toast('Данные восстановлены'); switchTab('order');
    } catch (err) { toast('Ошибка: ' + err.message); }
  });
  function renderSettings() {
    const kb = Math.round(dataSize() / 1024);
    $('#storageInfo').textContent = `Сейчас сохранено: прайсов ${S.priceLists.length}, заказов ${S.orders.length}, объём ≈ ${kb} КБ` + (D ? '.' : ' (лимит браузера ~5 000 КБ).');
    if (D) $('#dataPath').textContent = 'Папка: ' + D.dataDir();
    $('#tgUser').value = S.telegram || '';
    S.sounds = Object.assign({ greet: true, add: true, order: true }, S.sounds);
    $$('[data-sound]').forEach(c => { c.checked = S.sounds[c.dataset.sound] !== false; });
  }
  if (D) {
    $('#openDataDir').addEventListener('click', () => D.openDataDir());
    $('#restoreAuto').addEventListener('click', async () => {
      const list = D.listBackups();
      if (!list.length) { toast('Автокопий пока нет'); return; }
      openModal('Восстановить из автокопии', `<p class="muted">Программа сохраняет копию данных при каждом запуске. Выберите, к какому моменту вернуться. Текущие данные будут заменены (перед этим тоже сохранится копия).</p>
        <div class="errlog">${list.map(b => `<div class="e" style="display:flex;justify-content:space-between;align-items:center;gap:8px"><span>${esc(b.label)} <span class="muted small">${Math.round(b.size / 1024)} КБ</span></span><button class="small" data-restore="${esc(b.name)}">Восстановить</button></div>`).join('')}</div>`);
      $('#modalBody').onclick = ev => {
        const b = ev.target.closest('[data-restore]'); if (!b) return;
        try {
          const data = JSON.parse(D.readBackup(b.dataset.restore));
          if (!confirm(`Восстановить? Прайсов: ${(data.priceLists || []).length}, заказов: ${(data.orders || []).length}.`)) return;
          D.backupNow('before-restore');
          S = Object.assign(defaults(), data); _idxCache.clear(); save();
          $('#rate').value = S.rate || ''; renderRateDate();
          closeModal(); toast('Данные восстановлены'); switchTab('order');
        } catch (err) { toast('Ошибка: ' + err.message); }
      };
    });
  }

  // ---------- вкладки ----------
  function switchTab(name) {
    $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    $$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
    $('#totals').classList.toggle('hidden', name !== 'order');
    $('main').scrollTop = 0;
    if (name === 'order') renderOrder();
    if (name === 'lists') renderLists();
    if (name === 'history') renderHistory();
    if (name === 'orders') renderOrders();
    if (name === 'settings') renderSettings();
    if (name === 'feedback') renderFeedback();
    renderNavCounts();
  }
  function renderNavCounts() {
    $('#ordersCount').textContent = S.orders.length || '';
    const nf = S.feedback.filter(f => !f.sentAt).length;
    $('#feedbackCount').textContent = nf || '';
  }
  $('.tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) switchTab(b.dataset.tab); });
  document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) switchTab(g.dataset.goto); });

  // ---------- горячие клавиши ----------
  const TAB_KEYS = ['order', 'lists', 'history', 'orders', 'feedback', 'settings'];
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= TAB_KEYS.length) { e.preventDefault(); closeModal(); switchTab(TAB_KEYS[n - 1]); return; }
    if (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'а') {
      const active = $('.tab.active');
      const search = active && $('input[type=search]', active);
      if (search) { e.preventDefault(); search.focus(); search.select(); }
    }
  });

  // ---------- замечания и предложения ----------
  const DEFAULT_TELEGRAM = 'baxmypkavlad'; // кому по умолчанию уходят замечания
  const FEEDBACK_KINDS = { bug: 'Ошибка', idea: 'Предложение', note: 'Замечание' };
  function feedbackText(items) {
    const L = ['Калькулятор заказа — замечания', `Версия: ${D ? D.version : 'веб'} · ${fmtDateTime(new Date().toISOString())}`, ''];
    items.forEach((f, i) => { L.push(`${i + 1}. [${FEEDBACK_KINDS[f.kind] || 'Замечание'}] ${f.text}`, `   (${fmtDateTime(f.createdAt)}${f.where ? ', раздел: ' + f.where : ''})`); });
    const errs = window.ErrorLog ? window.ErrorLog.list() : [];
    if ($('#fbWithErrors') && $('#fbWithErrors').checked && errs.length) {
      L.push('', `Последние ошибки (${Math.min(errs.length, 5)} из ${errs.length}):`);
      errs.slice(-5).forEach(e => L.push(` - ${fmtDateTime(e.at)} ${e.message}`));
    }
    return L.join('\n');
  }
  function renderFeedback() {
    const open = S.feedback.filter(f => !f.sentAt), sent = S.feedback.filter(f => f.sentAt);
    const item = f => `<div class="fb-item ${f.sentAt ? 'sent' : ''}" data-fid="${f.id}">
        <div class="fb-top"><span class="badge ${f.kind === 'bug' ? 'up' : f.kind === 'idea' ? 'new' : 'eu'}">${FEEDBACK_KINDS[f.kind] || 'Замечание'}</span>
          <span class="muted small">${fmtDateTime(f.createdAt)}${f.sentAt ? ' · отправлено ' + fmtDateTime(f.sentAt) : ''}</span>
          <button class="small ghost danger" data-fdel title="Удалить">Удалить</button></div>
        <div class="fb-text">${esc(f.text)}</div></div>`;
    $('#fbList').innerHTML = (open.length ? open.map(item).join('') : '<div class="cart-empty">Новых замечаний нет.</div>') +
      (sent.length ? `<h3 class="fb-h">Уже отправлено</h3>` + sent.slice().reverse().map(item).join('') : '');
    $('#fbSend').disabled = !open.length;
    $('#fbSend').textContent = open.length ? `Отправить в Telegram (${open.length})` : 'Отправить в Telegram';
    renderNavCounts();
  }
  $('#fbAdd').addEventListener('click', () => {
    const text = $('#fbText').value.trim();
    if (!text) { $('#fbText').focus(); return; }
    S.feedback.push({ id: uid(), kind: $('#fbKind').value, text, createdAt: new Date().toISOString(), sentAt: null });
    save(); $('#fbText').value = ''; renderFeedback(); toast('Замечание сохранено');
  });
  $('#fbText').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('#fbAdd').click(); });
  $('#fbList').addEventListener('click', e => {
    if (!e.target.closest('[data-fdel]')) return;
    const id = e.target.closest('[data-fid]').dataset.fid;
    if (!confirm('Удалить это замечание?')) return;
    S.feedback = S.feedback.filter(f => f.id !== id); save(); renderFeedback();
  });
  function openExternal(url) { if (D) D.openExternal(url); else window.open(url, '_blank', 'noopener'); }
  $('#fbSend').addEventListener('click', async () => {
    const open = S.feedback.filter(f => !f.sentAt);
    if (!open.length) return;
    const text = feedbackText(open);
    await copy(text);
    const user = String(S.telegram || DEFAULT_TELEGRAM).trim().replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '');
    // Есть ник получателя — открываем чат с ним (текст уже в буфере, остаётся Ctrl+V). Нет — окно «Поделиться» Telegram.
    openExternal(user ? `https://t.me/${encodeURIComponent(user)}` : `https://t.me/share/url?url=${encodeURIComponent(' ')}&text=${encodeURIComponent(text)}`);
    openModal('Отправка в Telegram', `<p>Текст замечаний <b>скопирован</b>. Откроется Telegram${user ? ` с чатом <b>@${esc(user)}</b> — вставьте текст (Ctrl+V) и отправьте` : ' — выберите, кому отправить'}.</p>
      <textarea readonly>${esc(text)}</textarea>
      <div class="row"><button class="primary" id="fbMarkSent">Готово, я отправил</button><button id="fbCopyAgain">Скопировать ещё раз</button><button id="fbSaveTxt">Сохранить в файл</button></div>`);
    $('#fbCopyAgain').onclick = () => copy(text);
    $('#fbSaveTxt').onclick = () => download(`zamechaniya_${today()}.txt`, text);
    $('#fbMarkSent').onclick = () => {
      const now = new Date().toISOString();
      open.forEach(f => { f.sentAt = now; });
      save(); closeModal(); renderFeedback(); toast('Отмечено как отправленное');
    };
  });
  $('#fbCopy').addEventListener('click', () => {
    const open = S.feedback.filter(f => !f.sentAt);
    copy(feedbackText(open.length ? open : S.feedback));
  });
  $$('[data-sound]').forEach(c => c.addEventListener('change', () => {
    S.sounds = Object.assign({ greet: true, add: true, order: true }, S.sounds, { [c.dataset.sound]: c.checked });
    save(); if (c.checked) playSound(c.dataset.sound);
  }));
  $('#tgUser').addEventListener('change', e => { S.telegram = e.target.value.trim(); save(); toast('Сохранено'); });

  // ---------- журнал ошибок ----------
  function openErrors() {
    const errs = window.ErrorLog ? window.ErrorLog.list() : [];
    const text = errs.map(e => `[${e.at}] ${e.source || ''} ${e.message}\n${e.stack || ''}`).join('\n\n');
    openModal('Журнал ошибок', `<p class="muted">Сюда автоматически записываются сбои программы. Если что-то работает не так — отправьте журнал разработчику (кнопка «В замечания» добавит его к отправке в Telegram).</p>
      <div class="errlog">${errs.length ? errs.slice().reverse().map(e => `<div class="e"><span class="when">${fmtDateTime(e.at)}</span><b>${esc(e.message)}</b>${e.source ? ` <span class="muted small">${esc(e.source)}</span>` : ''}${e.stack ? `<pre>${esc(e.stack)}</pre>` : ''}</div>`).join('') : '<div class="e muted">Ошибок нет — всё работает как часы.</div>'}</div>
      <div class="row"><button id="elCopy" ${errs.length ? '' : 'disabled'}>Копировать</button><button id="elSave" ${errs.length ? '' : 'disabled'}>Сохранить в файл</button>
        <button id="elToFb" ${errs.length ? '' : 'disabled'}>В замечания</button>${D ? '<button id="elFolder">Открыть папку журнала</button>' : ''}<span class="spacer"></span><button id="elClear" class="danger" ${errs.length ? '' : 'disabled'}>Очистить</button></div>`);
    $('#elCopy').onclick = () => copy(text);
    $('#elSave').onclick = () => download(`oshibki_${today()}.txt`, text);
    $('#elToFb').onclick = () => {
      S.feedback.push({ id: uid(), kind: 'bug', text: 'Журнал ошибок:\n' + errs.slice(-10).map(e => `${fmtDateTime(e.at)} — ${e.message}`).join('\n'), createdAt: new Date().toISOString(), sentAt: null });
      save(); closeModal(); switchTab('feedback'); toast('Добавлено в замечания');
    };
    if (D) $('#elFolder').onclick = () => D.openDataDir();
    $('#elClear').onclick = () => { if (!confirm('Очистить журнал ошибок?')) return; window.ErrorLog.clear(); closeModal(); };
  }
  function renderErrCount() {
    const n = window.ErrorLog ? window.ErrorLog.list().length : 0;
    $('#sbErrCount').textContent = n ? n : '';
    $('#sbErrCount').classList.toggle('has', n > 0);
  }
  $('#sbErrors').addEventListener('click', openErrors);
  $('#openErrorsBtn').addEventListener('click', openErrors);
  if (window.ErrorLog) window.ErrorLog.onChange(renderErrCount);
  renderErrCount();

  // ---------- версия и обновления ----------
  const UPDATE_TEXT = {
    checking: () => 'Проверяю обновления…', none: () => 'Обновлений нет', available: u => `Скачиваю версию ${u.version}…`,
    progress: u => `Скачиваю обновление: ${Math.round(u.percent || 0)}%`, ready: u => `Версия ${u.version} готова — перезапустить`,
    error: u => 'Не удалось проверить обновления', dev: () => 'Обновления работают в установленной версии',
  };
  let updateState = null;
  function renderUpdate(u) {
    updateState = u;
    const t = u && UPDATE_TEXT[u.state] ? UPDATE_TEXT[u.state](u) : '';
    const el = $('#sbUpdate');
    el.textContent = t + (u && u.state === 'none' && u.at ? ` · проверено ${new Date(u.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : '');
    el.title = u && u.state === 'error' ? (u.message || '') : '';
    el.classList.toggle('ready', !!u && u.state === 'ready');
    el.style.cursor = u && u.state === 'ready' ? 'pointer' : '';
    $('#aboutUpdate').textContent = t ? '· ' + t : '';
  }
  if (D) {
    $('#sbVersion').textContent = 'Версия ' + D.version;
    $('#aboutVersion').textContent = D.version;
    D.onUpdate(u => {
      renderUpdate(u);
      if (u.state === 'ready') toast(`Обновление ${u.version} скачано. Нажмите внизу, чтобы перезапустить.`);
      if (u.state === 'none' && u.manual) toast('У вас последняя версия');
      if (u.state === 'error' && u.manual) toast('Не удалось проверить обновления: ' + (u.message || 'нет связи'));
    });
    const manualCheck = () => D.checkUpdates();
    $('#sbCheck').addEventListener('click', manualCheck);
    $('#checkUpdatesBtn').addEventListener('click', manualCheck);
    $('#sbUpdate').addEventListener('click', () => {
      if (updateState && updateState.state === 'ready' && confirm('Перезапустить программу и установить обновление? Данные сохранены.')) D.installUpdate();
    });
  }

  // ---------- первый запуск в приложении: перенос данных ----------
  function firstRunHint() {
    if (!D || S.priceLists.length || S.orders.length || localStorage.getItem('orderCalc.welcomeShown')) return;
    localStorage.setItem('orderCalc.welcomeShown', '1');
    openModal('Добро пожаловать', `<p>Если вы уже пользовались калькулятором в браузере, перенесите данные:</p>
      <ol><li>Откройте старый калькулятор в браузере → «Резервная копия» → <b>Скачать резервную копию (.json)</b>.</li>
      <li>Здесь нажмите кнопку ниже и выберите этот файл.</li></ol>
      <div class="row"><label class="file btnlike primary-like">Загрузить резервную копию… <input type="file" id="welcomeImport" accept=".json,application/json"></label>
      <button data-close>Начать с нуля</button></div>`);
    $('#welcomeImport').addEventListener('change', e => {
      const dt = new DataTransfer(); dt.items.add(e.target.files[0]);
      const inp = $('#importFile'); inp.files = dt.files; closeModal(); inp.dispatchEvent(new Event('change'));
    });
  }

  resetImport();
  switchTab(S.priceLists.length ? 'order' : 'lists');
  firstRunHint();

  // ---------- приветствие при каждом запуске программы ----------
  function showGreeting() {
    if (!D) return;
    const el = document.createElement('div');
    el.className = 'greet';
    el.innerHTML = '<div class="greet-box" role="dialog" aria-label="Приветствие"><img class="greet-photo" src="assets/greet.jpg" alt="" onerror="this.remove()"><div class="greet-text">Привет Любимый Дима!</div><button class="primary big" data-greet-close>Привет!</button></div>';
    const audio = playSound('greet');
    const close = () => { try { if (audio) audio.pause(); } catch (e) { /* ignore */ } el.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); close(); } };
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-greet-close]')) close(); });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(el);
    $('[data-greet-close]', el).focus();
  }
  try { showGreeting(); } catch (e) { console.error('Приветствие', e); }
})();
