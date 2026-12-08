/* Журнал ошибок: ловит все сбои страницы и хранит их (в приложении — в файле, в браузере — в localStorage). */
(function () {
  'use strict';
  const KEY = 'orderCalc.errors';
  const MAX = 300;
  const D = window.desktop || null;
  const listeners = [];
  function read() {
    try { return JSON.parse((D ? D.readErrors() : localStorage.getItem(KEY)) || '[]'); } catch (e) { return []; }
  }
  function write(list) {
    try {
      const json = JSON.stringify(list.slice(-MAX));
      if (D) D.writeErrors(json); else localStorage.setItem(KEY, json);
    } catch (e) { /* журнал не должен ронять программу */ }
    listeners.forEach(fn => { try { fn(); } catch (e) { /* ignore */ } });
  }
  let last = '';
  function add(message, stack, source) {
    const msg = String(message || 'Неизвестная ошибка').slice(0, 1000);
    const sig = msg + '|' + (stack || '').slice(0, 200);
    if (sig === last) return; // не засорять журнал одной и той же ошибкой подряд
    last = sig;
    const list = read();
    list.push({ at: new Date().toISOString(), message: msg, stack: String(stack || '').slice(0, 4000), source: source || '' });
    write(list);
  }
  window.addEventListener('error', e => add(e.message, e.error && e.error.stack, (e.filename || '').split('/').pop() + (e.lineno ? ':' + e.lineno : '')));
  window.addEventListener('unhandledrejection', e => {
    const r = e.reason;
    add(r && r.message ? r.message : String(r), r && r.stack, 'promise');
  });
  const origError = console.error;
  console.error = function () {
    try {
      const args = Array.from(arguments);
      const err = args.find(a => a instanceof Error);
      add(args.map(a => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' '), err && err.stack, 'console');
    } catch (e) { /* ignore */ }
    return origError.apply(console, arguments);
  };
  if (D && D.onMainError) D.onMainError(() => listeners.forEach(fn => fn()));
  window.ErrorLog = {
    add, list: read,
    clear() { write([]); last = ''; },
    onChange(fn) { listeners.push(fn); },
  };
})();
