/* Распознавание прайс-листа поставщика + общие утилиты.
   Работает и в браузере (window.OrderParser), и в node (module.exports) — для тестов. */
(function (root) {
  'use strict';

  const COLORS = new Set([
    // en
    'black', 'white', 'grey', 'gray', 'silver', 'gold', 'blue', 'navy', 'red', 'green', 'yellow',
    'purple', 'violet', 'pink', 'orange', 'lavender', 'lilac', 'mint', 'graphite', 'titanium',
    'cream', 'lime', 'coral', 'midnight', 'starlight', 'ultramarine', 'teal', 'beige', 'brown',
    'bronze', 'cyan', 'aqua', 'rose', 'peach', 'sand', 'olive', 'charcoal', 'onyx', 'obsidian',
    'porcelain', 'hazel', 'jade', 'emerald', 'sapphire', 'copper', 'champagne', 'ivory', 'snow',
    'frost', 'glacier', 'cobalt', 'indigo', 'magenta', 'burgundy', 'khaki', 'sage', 'denim',
    'turquoise', 'amber', 'platinum', 'pearl', 'iceblue', 'skyblue', 'blush', 'wintergreen',
    'blueblack', 'jetblack', 'black/blue',
    // cz
    'černá', 'cerna', 'bílá', 'bila', 'šedá', 'seda', 'modrá', 'modra', 'červená', 'cervena',
    'zelená', 'zelena', 'žlutá', 'zluta', 'fialová', 'fialova', 'růžová', 'ruzova', 'zlatá',
    'zlata', 'stříbrná', 'stribrna', 'oranžová', 'oranzova', 'tyrkysová', 'béžová',
    // ru
    'черный', 'чёрный', 'белый', 'серый', 'синий', 'голубой', 'красный', 'зеленый', 'зелёный',
    'желтый', 'жёлтый', 'фиолетовый', 'розовый', 'золотой', 'серебристый', 'оранжевый', 'бежевый',
    'графитовый', 'лавандовый', 'мятный',
  ]);

  // Слова, которые склеиваются со следующим цветом: "Light Blue", "Awesome Graphite", "Titanium Gray"
  const PREFIXES = new Set([
    'light', 'dark', 'deep', 'pale', 'ice', 'icy', 'awesome', 'phantom', 'natural', 'desert',
    'space', 'sierra', 'alpine', 'pacific', 'mystic', 'cosmic', 'midnight', 'jet', 'matte',
    'glossy', 'pastel', 'sky', 'ocean', 'forest', 'aurora', 'titanium', 'cloud', 'storm', 'shadow',
    'electric', 'neon', 'royal', 'rose', 'mist', 'misty', 'aqua', 'lemon', 'mint', 'arctic',
    'polar', 'starry', 'sunset', 'moonlight', 'lunar', 'stellar', 'graphite', 'carbon', 'hazy',
    'sea', 'emerald', 'sapphire', 'silver', 'gold', 'navy', 'tmavě', 'světle', 'svetle', 'tmave',
    'темно', 'светло', 'тёмно',
  ]);
  // Слова, которые склеиваются с предыдущим цветом: "Black Titanium"
  const SUFFIXES = new Set(['titanium', 'titan']);

  const BRANDS = ['samsung', 'apple', 'iphone', 'xiaomi', 'redmi', 'poco', 'google', 'pixel', 'motorola',
    'moto', 'oneplus', 'oppo', 'realme', 'honor', 'huawei', 'nokia', 'sony', 'vivo', 'nothing', 'zte',
    'tcl', 'blackview', 'doogee', 'ulefone', 'cat', 'asus', 'infinix', 'tecno', 'hmd', 'fairphone'];

  const NON_EU_RE = /\bnon[\s\-_.]*eu\b|\bnoneu\b|\bmimo\s*eu\b|\bне\s*(?:ес|eu)\b|\bglobal\b|\bgl\b|\bintl\b|\binternational\b|\basia\b|\bhk\b|\bcn\b/i;
  const EU_RE = /\beu\b|\bес\b|\beuro?pe\b|\beu[\s\-]?(?:spec|version|verze)\b/i;

  const NUM = '(\\d{1,3}(?:[ \\u00a0.,]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)';
  const CUR_RE = new RegExp('(?:€|eur\\b|euro\\b)\\s*' + NUM + '|' + NUM + '\\s*(?:€|eur\\b|euro\\b|,-\\s*€)', 'ig');

  function stripDiacritics(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
  }

  function parseNumber(raw) {
    let s = String(raw).replace(/[\s ]/g, '');
    if (!s) return NaN;
    const lastDot = s.lastIndexOf('.');
    const lastComma = s.lastIndexOf(',');
    if (lastDot >= 0 && lastComma >= 0) {
      const dec = lastDot > lastComma ? '.' : ',';
      const thou = dec === '.' ? ',' : '.';
      s = s.split(thou).join('').replace(dec, '.');
    } else if (lastComma >= 0) {
      const after = s.length - lastComma - 1;
      s = (after === 3 && s.split(',').length === 2 && s.length > 4) ? s.replace(',', '') : s.replace(/,/g, '.');
      if (s.split('.').length > 2) s = s.replace(/\.(?=.*\.)/g, '');
    } else if (lastDot >= 0) {
      const parts = s.split('.');
      if (parts.length > 2 || (parts[1] && parts[1].length === 3)) s = parts.join('');
    }
    return parseFloat(s);
  }

  function isColorWord(w) {
    const l = w.toLowerCase();
    return COLORS.has(l) || COLORS.has(stripDiacritics(l));
  }
  function isPrefixWord(w) {
    const l = w.toLowerCase();
    return PREFIXES.has(l) || PREFIXES.has(stripDiacritics(l));
  }

  function titleCase(s) {
    return s.split(' ').map(w => w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w).join(' ');
  }

  /** Разбить строку токенов цвета без разделителей: "Grey Blue Red" → ["Grey","Blue","Red"] */
  function splitColorWords(words) {
    const out = [];
    let i = 0;
    while (i < words.length) {
      let parts = [];
      // цепочка префиксов, за которой идёт цвет
      let j = i;
      while (j < words.length - 1 && isPrefixWord(words[j]) && (isColorWord(words[j + 1]) || isPrefixWord(words[j + 1]))) {
        parts.push(words[j]);
        j++;
      }
      parts.push(words[j]);
      j++;
      if (j < words.length && SUFFIXES.has(words[j].toLowerCase()) && !parts.some(p => SUFFIXES.has(p.toLowerCase()))) {
        parts.push(words[j]);
        j++;
      }
      out.push(titleCase(parts.join(' ')));
      i = j;
    }
    return out;
  }

  const SEP_TOKEN = '\u0001';

  function tokenize(text) {
    const raw = text.replace(/[()[\]{}]/g, ' ').split(/\s+/).filter(Boolean);
    const out = [];
    for (const t of raw) {
      // запятые/точки с запятой/палки/плюс — всегда разделители
      const pieces = t.split(/([,;|+&])/).filter(p => p !== '');
      for (const p of pieces) {
        if (/^[,;|+&]$/.test(p)) { out.push(SEP_TOKEN); continue; }
        // "/" — разделитель, только если все части — цвета ("Grey/Blue"), иначе это память "8/256"
        if (p.includes('/')) {
          const sub = p.split('/').filter(Boolean);
          if (sub.length > 1 && sub.every(s => isColorWord(s) || isPrefixWord(s))) {
            sub.forEach((s, idx) => { if (idx) out.push(SEP_TOKEN); out.push(s); });
            continue;
          }
        }
        out.push(p);
      }
    }
    return out;
  }

  const JOINERS = new Set(['and', 'a', 'и', 'or', 'nebo', 'или', '-', '–', '—']);

  function extractColors(tokens) {
    // ищем начало цветового блока (не первое слово: "Black Shark" и т.п.)
    let start = -1;
    for (let k = 1; k < tokens.length; k++) {
      const t = tokens[k];
      if (t === SEP_TOKEN) continue;
      if (isColorWord(t)) { start = k; break; }
      if (isPrefixWord(t)) {
        let m = k + 1;
        while (m < tokens.length && isPrefixWord(tokens[m]) && !isColorWord(tokens[m])) m++;
        if (m < tokens.length && isColorWord(tokens[m])) { start = k; break; }
      }
    }
    if (start < 0) return { modelTokens: tokens.filter(t => t !== SEP_TOKEN), colors: [] };

    let end = start;
    while (end < tokens.length) {
      const t = tokens[end];
      if (t === SEP_TOKEN || isColorWord(t) || isPrefixWord(t) || SUFFIXES.has(t.toLowerCase())) { end++; continue; }
      if (JOINERS.has(t.toLowerCase()) && end + 1 < tokens.length && (isColorWord(tokens[end + 1]) || isPrefixWord(tokens[end + 1]))) { end++; continue; }
      break;
    }
    // хвостовые префиксы без цвета возвращаем в модель
    while (end > start && tokens[end - 1] !== SEP_TOKEN && !isColorWord(tokens[end - 1]) && !SUFFIXES.has(tokens[end - 1].toLowerCase())) end--;

    const colorTokens = tokens.slice(start, end);
    const groups = [[]];
    for (const t of colorTokens) {
      if (t === SEP_TOKEN || JOINERS.has(t.toLowerCase())) { if (groups[groups.length - 1].length) groups.push([]); }
      else groups[groups.length - 1].push(t);
    }
    const colors = [];
    for (const g of groups) if (g.length) colors.push(...splitColorWords(g));

    const modelTokens = tokens.slice(0, start).concat(tokens.slice(end)).filter(t => t !== SEP_TOKEN);
    return { modelTokens, colors: Array.from(new Set(colors)) };
  }

  function cleanModel(tokens) {
    let t = tokens.slice();
    const junk = /^[-–—:=|*.•·>,;]+$/;
    t = t.filter(x => !junk.test(x));
    return t.join(' ').replace(/\s+/g, ' ').replace(/^[-–—:|*•\s]+|[-–—:|*•,\s]+$/g, '').trim();
  }

  function detectDist(s) {
    if (NON_EU_RE.test(s)) return 'NON EU';
    if (EU_RE.test(s)) return 'EU';
    return null;
  }
  function removeDist(s) {
    return s.replace(new RegExp(NON_EU_RE.source, 'ig'), ' ').replace(new RegExp(EU_RE.source, 'ig'), ' ');
  }

  function extractPrice(s) {
    let last = null, m;
    CUR_RE.lastIndex = 0;
    while ((m = CUR_RE.exec(s))) last = m;
    if (last) {
      return { price: parseNumber(last[1] || last[2]), rest: s.slice(0, last.index) + ' ' + s.slice(last.index + last[0].length) };
    }
    return null;
  }

  function extractTrailingPrice(s) {
    // число в конце строки (не память "128GB" и не "8/256")
    const m = s.match(/(^|[\s:=\-–—|])(\d{1,3}(?:[  ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:,-)?[\s\-–—|:]*$/);
    if (!m) return null;
    const before = s.slice(0, m.index + m[1].length).trim();
    if (!before || /\/$/.test(before)) return null;
    // "iPhone 16" — номер модели, а не цена: перед числом должно быть хотя бы 2 слова
    if (before.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length < 2) return null;
    const price = parseNumber(m[2]);
    if (!(price > 0)) return null;
    return { price, rest: before };
  }

  function parseHeader(line) {
    // "SAMSUNG", "SAMSUNG ACCESSORIES", "APPLE (Indian spec)", "SAMSUNG NON EU", "GOOGLE"
    const clean = line.replace(/[:=*#]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length > 40) return null;
    const dist = detectDist(clean);
    const spec = (clean.match(/\(([^)]+)\)/) || [])[1] || '';
    const words = removeDist(clean.replace(/\([^)]*\)/g, ' ')).replace(/\s+/g, ' ').trim();
    const first = (words.split(' ')[0] || '').toLowerCase();
    const brand = BRANDS.includes(first) ? titleCase(first) : null;
    const letters = clean.replace(/[^\p{L}]/gu, '');
    const isUpper = letters && letters === letters.toUpperCase();
    if (!brand && !dist && !isUpper) return null;
    return { brand, dist, spec: spec.trim(), group: titleCase(words) || (dist || '') };
  }

  function withBrand(model, brand, spec) {
    let m = model;
    if (brand) {
      const b = brand.toLowerCase();
      const has = m.toLowerCase().includes(b) ||
        (b === 'apple' && /iphone|ipad|airpods|macbook|watch/i.test(m)) ||
        (b === 'google' && /pixel/i.test(m)) ||
        (b === 'xiaomi' && /^(redmi|poco)\b/i.test(m)) ||
        (b === 'motorola' && /^moto\b/i.test(m));
      if (!has) m = brand + ' ' + m;
    }
    if (spec && !m.toLowerCase().includes(spec.toLowerCase())) m += ' (' + spec + ')';
    return m;
  }

  const DIST_PART_RE = /^(non[\s\-_.]*eu|noneu|eu)$/i;

  /** Структурный разбор: "A17 5G 4/128GB (A176): black, blue, grey, EU" */
  function parseStructured(work) {
    const parts = work.split(',').map(p => p.replace(/^[\s\-–—|]+|[\s\-–—|]+$/g, '').trim());
    while (parts.length && !parts[parts.length - 1]) parts.pop();
    let idx = -1;
    for (let i = parts.length - 1; i >= 0; i--) if (DIST_PART_RE.test(parts[i])) { idx = i; break; }
    if (idx < 0) return null;
    const dist = /non/i.test(parts[idx]) ? 'NON EU' : 'EU';
    const head = parts.slice(0, idx).join(', ');
    let model, colors = [];
    const colon = head.lastIndexOf(':');
    if (colon >= 0) {
      model = head.slice(0, colon).trim();
      colors = head.slice(colon + 1).split(',').map(c => c.trim()).filter(Boolean).map(titleCase);
    } else {
      model = head.trim();
    }
    if (!model) return null;
    return { model, colors: Array.from(new Set(colors)), dist };
  }

  /**
   * Распознать текст прайса.
   * @returns {{rows: Array<{model,color,dist,price,group,src}>, skipped: string[]}}
   */
  function parsePriceList(text, opts) {
    const defaultDist = (opts && opts.defaultDist) || 'EU';
    let section = null;
    let header = { brand: null, spec: '', group: '' };
    const rows = [];
    const skipped = [];

    const lines = String(text || '').replace(/\r/g, '').split('\n');
    for (const original of lines) {
      const line = original.replace(/\t+/g, ', ').replace(/\s+/g, ' ').trim();
      if (!line) continue;

      let priceInfo = extractPrice(line);
      const work = priceInfo ? priceInfo.rest : line;
      if (!priceInfo) {
        priceInfo = extractTrailingPrice(work);
      }

      if (!priceInfo || !(priceInfo.price > 0)) {
        const h = parseHeader(line);
        if (h) {
          header = h;
          section = h.dist || null;
          continue;
        }
        skipped.push(original.trim());
        continue;
      }

      let parsed = parseStructured(priceInfo.rest);
      if (!parsed) {
        const lineDist = detectDist(priceInfo.rest);
        const tokens = tokenize(removeDist(priceInfo.rest));
        const ex = extractColors(tokens);
        const model = cleanModel(ex.modelTokens);
        if (model) parsed = { model, colors: ex.colors, dist: lineDist || section || defaultDist };
      }
      if (!parsed) { skipped.push(original.trim()); continue; }

      const model = withBrand(parsed.model, header.brand, header.spec);
      const group = header.brand || header.group || 'Другое';
      const list = parsed.colors.length ? parsed.colors : [''];
      for (const color of list) {
        rows.push({ model, color, dist: parsed.dist, price: Math.round(priceInfo.price * 100) / 100, group, src: original.trim() });
      }
    }
    return { rows, skipped };
  }

  /** Ключ модели для сравнения цен между прайсами */
  function modelKey(model) {
    let s = stripDiacritics(String(model).toLowerCase());
    s = s.replace(/\bgalaxy\b/g, ' ');
    s = s.replace(/(\d+)\s*(gb|tb)\b/g, (m, n, u) => n + (u === 'tb' ? 'tb' : ''));
    s = s.replace(/\s*\/\s*/g, '/');
    s = s.replace(/[^a-z0-9/+]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s;
  }
  function colorKey(color) {
    return stripDiacritics(String(color || '').toLowerCase()).replace(/gray/g, 'grey').replace(/[^a-z0-9]+/g, '');
  }
  function variantKey(model, dist, color) {
    return modelKey(model) + '|' + dist + '|' + colorKey(color);
  }
  function itemKey(model, dist) {
    return modelKey(model) + '|' + dist;
  }

  const api = { parsePriceList, parseNumber, modelKey, variantKey, itemKey, titleCase, splitColorWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.OrderParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
