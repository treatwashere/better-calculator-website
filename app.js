/* ==========================================================================
   Better Calculator — application
   ========================================================================== */
(() => {
  'use strict';

  const E = window.CalcEngine;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const store = {
    get(k, d) {
      try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; }
    },
    set(k, v) {
      try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ }
    },
  };

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const ICON = {
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 5.5h10.4a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8.6a1 1 0 0 1-.75-.34L3 12l4.85-6.16a1 1 0 0 1 .75-.34z"/><path d="m11.5 9.5 5 5m0-5-5 5"/></svg>',
    plusminus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5h7M7 4v7M17.5 3.5 6.5 20.5M13.5 16.5h7"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg>',
    clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4.5v4h4"/><path d="M12 7.5V12l3 2"/></svg>',
  };

  /* ------------------------------------------------------------------ */
  /* Elements                                                            */
  /* ------------------------------------------------------------------ */
  const el = {
    calc: $('#calc'),
    main: $('#mainDisplay'),
    preview: $('#preview'),
    radInd: $('#radInd'),
    memInd: $('#memInd'),
    sciWrap: $('#sciWrap'),
    sciGrid: $('#sciGrid'),
    basicGrid: $('#basicGrid'),
    modeBtn: $('#modeBtn'),
    modeMenu: $('#modeMenu'),
    menuCatcher: $('#menuCatcher'),
    historyBtn: $('#historyBtn'),
    sheet: $('#historySheet'),
    sheetBackdrop: $('#sheetBackdrop'),
    sheetGrab: $('#sheetGrab'),
    histBody: $('#histBody'),
    histEdit: $('#histEdit'),
    histDone: $('#histDone'),
    themeSwitch: $('#themeSwitch'),
    themeLabel: $('#themeLabel'),
  };

  /* ------------------------------------------------------------------ */
  /* Calculator state                                                    */
  /* ------------------------------------------------------------------ */
  const MAX_DIGITS = 16;
  const S = {
    mode: store.get('calc.mode', 'basic'),
    tokens: [],
    entry: null,          // number currently being typed (string)
    result: 0,            // last result
    justEvaluated: false,
    preview: '',
    lastOp: null,         // for repeated "="
    error: false,
    memory: store.get('calc.memory', 0),
    second: false,
    deg: store.get('calc.deg', true),
  };
  if (!['basic', 'scientific', 'notes', 'convert'].includes(S.mode)) S.mode = 'basic';

  const lastTok = () => S.tokens[S.tokens.length - 1];
  const numTok = (v, label) => ({ t: 'num', v, label: label ?? E.formatNumber(v) });

  const OPSYM = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^', root: 'ʸ√', EE: 'E' };

  function tokensToString(toks) {
    let s = '';
    for (const t of toks) {
      if (t.t === 'num') s += t.label ?? E.formatNumber(t.v);
      else if (t.t === 'op') s += ' ' + OPSYM[t.v] + ' ';
      else if (t.t === 'lp') s += '(';
      else if (t.t === 'rp') s += ')';
    }
    return s.replace(/\s+/g, ' ').replace(/\(\s/g, '(').trim();
  }

  function formatEntry(s) {
    const neg = s.startsWith('-');
    if (neg) s = s.slice(1);
    const [i, d] = s.split('.');
    const int = (i || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + int + (d !== undefined ? '.' + d : '');
  }

  function safeEval(toks) {
    try { return E.evaluate(toks); } catch { return NaN; }
  }

  /** Index range [start, end) of the operand at the end of the token list. */
  function operandRange() {
    const n = S.tokens.length;
    const last = S.tokens[n - 1];
    if (!last) return null;
    if (last.t === 'num') return [n - 1, n];
    if (last.t === 'rp') {
      let depth = 0;
      for (let i = n - 1; i >= 0; i--) {
        const t = S.tokens[i];
        if (t.t === 'rp') depth++;
        else if (t.t === 'lp' && --depth === 0) return [i, n];
      }
    }
    return null;
  }

  function partialValue() {
    const t = S.tokens.slice();
    while (t.length && (lastOf(t).t === 'op' || lastOf(t).t === 'lp')) t.pop();
    if (!t.length) return 0;
    const v = safeEval(t);
    return Number.isFinite(v) ? v : 0;
  }
  const lastOf = (a) => a[a.length - 1];

  function currentValue() {
    if (S.entry != null) return Number(S.entry) || 0;
    if (S.justEvaluated || !S.tokens.length) return S.result;
    const r = operandRange();
    if (r) {
      const v = safeEval(S.tokens.slice(r[0], r[1]));
      return Number.isFinite(v) ? v : 0;
    }
    return partialValue();
  }

  function openParens() {
    let n = 0;
    for (const t of S.tokens) { if (t.t === 'lp') n++; else if (t.t === 'rp') n--; }
    return n;
  }

  function commitEntry() {
    if (S.entry != null) {
      const clean = S.entry.replace(/\.$/, '');
      S.tokens.push({ t: 'num', v: Number(S.entry) || 0, label: formatEntry(clean === '-' ? '0' : clean) });
      S.entry = null;
    }
  }

  function setError(label) {
    S.error = true;
    S.preview = label || '';
    S.tokens = [];
    S.entry = null;
    S.justEvaluated = false;
  }

  function clearAll() {
    Object.assign(S, { tokens: [], entry: null, result: 0, justEvaluated: false, preview: '', error: false, lastOp: null });
  }

  function startFreshIfDone() {
    if (S.error) clearAll();
    if (S.justEvaluated) {
      S.justEvaluated = false;
      S.tokens = [];
      S.preview = '';
      S.result = 0;
    }
  }

  /* ---------- input actions ---------- */
  function inputDigit(d) {
    startFreshIfDone();
    if (S.entry == null) {
      const last = lastTok();
      if (last && last.t === 'num') S.tokens.pop();
      else if (last && last.t === 'rp') S.tokens.push({ t: 'op', v: '*' });
      S.entry = d;
      return;
    }
    if (S.entry.replace(/[^\d]/g, '').length >= MAX_DIGITS) { nudge(); return; }
    if (S.entry === '0') S.entry = d;
    else if (S.entry === '-0') S.entry = '-' + d;
    else S.entry += d;
  }

  function inputDot() {
    startFreshIfDone();
    if (S.entry == null) {
      const last = lastTok();
      if (last && last.t === 'num') S.tokens.pop();
      else if (last && last.t === 'rp') S.tokens.push({ t: 'op', v: '*' });
      S.entry = '0.';
    } else if (!S.entry.includes('.')) {
      S.entry += '.';
    }
  }

  function inputOp(o) {
    if (S.error) return;
    if (S.justEvaluated) {
      S.justEvaluated = false;
      S.tokens = [numTok(S.result)];
      S.preview = '';
    }
    commitEntry();
    const last = lastTok();
    if (!last) S.tokens.push(numTok(S.result));
    else if (last.t === 'op') S.tokens.pop();
    else if (last.t === 'lp') {
      if (o === '-') S.entry = '-0';
      return;
    }
    S.tokens.push({ t: 'op', v: o });
  }

  function equals() {
    if (S.error) { clearAll(); return; }
    if (S.justEvaluated) {
      if (!S.lastOp) return;
      S.tokens = [numTok(S.result), { t: 'op', v: S.lastOp.op }, S.lastOp.operand];
      S.justEvaluated = false;
    }
    commitEntry();
    while (S.tokens.length && (lastTok().t === 'op' || lastTok().t === 'lp')) S.tokens.pop();
    if (!S.tokens.length) return;
    for (let i = openParens(); i > 0; i--) S.tokens.push({ t: 'rp' });

    const n = S.tokens.length;
    S.lastOp = n >= 3 && S.tokens[n - 1].t === 'num' && S.tokens[n - 2].t === 'op'
      ? { op: S.tokens[n - 2].v, operand: S.tokens[n - 1] } : null;

    const expr = tokensToString(S.tokens);
    const v = E.clean(safeEval(S.tokens));
    if (!Number.isFinite(v)) { setError(expr); return; }

    const single = n === 1;
    S.result = v;
    S.preview = single ? (S.tokens[0].label !== E.formatNumber(v) ? S.tokens[0].label : '') : expr;
    if (!single || S.preview) addHistory(expr, v);
    S.tokens = [];
    S.justEvaluated = true;
    bumpDisplay();
  }

  function backspace() {
    if (S.error) { clearAll(); return; }
    if (S.justEvaluated) return;
    if (S.entry != null) {
      S.entry = S.entry.slice(0, -1);
      if (S.entry === '' || S.entry === '-') S.entry = null;
      return;
    }
    S.tokens.pop();
  }

  function openParen() {
    startFreshIfDone();
    if (S.entry != null) { commitEntry(); S.tokens.push({ t: 'op', v: '*' }); }
    else {
      const last = lastTok();
      if (last && (last.t === 'num' || last.t === 'rp')) S.tokens.push({ t: 'op', v: '*' });
    }
    S.tokens.push({ t: 'lp' });
  }

  function closeParen() {
    if (S.error || S.justEvaluated || openParens() <= 0) return;
    commitEntry();
    const last = lastTok();
    if (!last || last.t === 'op' || last.t === 'lp') return;
    S.tokens.push({ t: 'rp' });
  }

  /** Replace the operand at the end of the expression with a computed value. */
  function replaceOperand(v, label) {
    if (!Number.isFinite(v)) { setError(label); return; }
    v = E.clean(v);
    if (S.justEvaluated) { S.justEvaluated = false; S.tokens = []; S.preview = ''; }
    if (S.entry != null) S.entry = null;
    else {
      const r = operandRange();
      if (r) S.tokens.splice(r[0], r[1] - r[0]);
    }
    S.tokens.push({ t: 'num', v, label });
  }

  /** Insert a constant (π, e, Rand, memory) as the current operand. */
  function insertConstant(v, label) {
    if (S.error) clearAll();
    if (S.justEvaluated) { S.justEvaluated = false; S.tokens = []; S.preview = ''; }
    if (S.entry != null) S.entry = null;
    else {
      const last = lastTok();
      if (last && last.t === 'num') S.tokens.pop();
      else if (last && last.t === 'rp') S.tokens.push({ t: 'op', v: '*' });
    }
    S.tokens.push({ t: 'num', v: E.clean(v), label: label ?? E.formatNumber(v) });
  }

  /** Current operand value plus its display string (for labels). */
  function operandInfo() {
    if (S.entry != null) return { v: Number(S.entry) || 0, s: formatEntry(S.entry.replace(/\.$/, '')) };
    if (S.justEvaluated || !S.tokens.length) return { v: S.result, s: E.formatNumber(S.result) };
    const r = operandRange();
    if (r) {
      const slice = S.tokens.slice(r[0], r[1]);
      const isGroup = slice[0].t === 'lp';
      return { v: safeEval(slice), s: tokensToString(isGroup ? slice.slice(1, -1) : slice), group: isGroup, range: r };
    }
    const v = partialValue();
    return { v, s: E.formatNumber(v) };
  }

  const wrap = (s) => (/^[\d.,]+$|^[πe]$/.test(s) ? s : `(${s})`);
  const toRad = (x) => (S.deg ? (x * Math.PI) / 180 : x);
  const fromRad = (x) => (S.deg ? (x * 180) / Math.PI : x);
  const snap = (v) => (Math.abs(v) < 1e-12 ? 0 : v);

  const UNARY = {
    x2: [(v) => v * v, (s) => wrap(s) + '²'],
    x3: [(v) => v * v * v, (s) => wrap(s) + '³'],
    ex: [(v) => Math.exp(v), (s) => 'e^' + wrap(s)],
    '2x': [(v) => Math.pow(2, v), (s) => '2^' + wrap(s)],
    '10x': [(v) => Math.pow(10, v), (s) => '10^' + wrap(s)],
    inv: [(v) => (v === 0 ? NaN : 1 / v), (s) => '1/' + wrap(s)],
    sqrt: [(v) => (v < 0 ? NaN : Math.sqrt(v)), (s) => '√' + wrap(s)],
    cbrt: [(v) => Math.cbrt(v), (s) => '∛' + wrap(s)],
    ln: [(v) => (v <= 0 ? NaN : Math.log(v)), (s) => `ln(${s})`],
    log2: [(v) => (v <= 0 ? NaN : Math.log2(v)), (s) => `log₂(${s})`],
    log10: [(v) => (v <= 0 ? NaN : Math.log10(v)), (s) => `log(${s})`],
    fact: [(v) => E.factorial(v), (s) => wrap(s) + '!'],
    sin: [(v) => snap(Math.sin(toRad(v))), (s) => `sin(${s})`],
    cos: [(v) => snap(Math.cos(toRad(v))), (s) => `cos(${s})`],
    tan: [(v) => (S.deg && Math.abs(v % 180) === 90 ? NaN : snap(Math.tan(toRad(v)))), (s) => `tan(${s})`],
    asin: [(v) => fromRad(Math.asin(v)), (s) => `sin⁻¹(${s})`],
    acos: [(v) => fromRad(Math.acos(v)), (s) => `cos⁻¹(${s})`],
    atan: [(v) => fromRad(Math.atan(v)), (s) => `tan⁻¹(${s})`],
    sinh: [(v) => Math.sinh(v), (s) => `sinh(${s})`],
    cosh: [(v) => Math.cosh(v), (s) => `cosh(${s})`],
    tanh: [(v) => Math.tanh(v), (s) => `tanh(${s})`],
    asinh: [(v) => Math.asinh(v), (s) => `sinh⁻¹(${s})`],
    acosh: [(v) => Math.acosh(v), (s) => `cosh⁻¹(${s})`],
    atanh: [(v) => Math.atanh(v), (s) => `tanh⁻¹(${s})`],
    neg: [(v) => -v, (s) => '−' + wrap(s)],
  };
  const SECOND = { ex: '2x', ln: 'log2', sin: 'asin', cos: 'acos', tan: 'atan', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };

  function applyUnary(name) {
    if (S.error) return;
    const [f, lab] = UNARY[name];
    const info = operandInfo();
    replaceOperand(f(info.v), lab(info.s));
  }

  function negate() {
    if (S.error) return;
    if (S.entry != null) {
      S.entry = S.entry.startsWith('-') ? S.entry.slice(1) : '-' + S.entry;
      return;
    }
    if (!S.justEvaluated && lastTok() && lastTok().t === 'op') { S.entry = '-0'; return; }
    applyUnary('neg');
  }

  function percent() {
    if (S.error) return;
    const info = operandInfo();
    let base = null;
    if (!S.justEvaluated) {
      const start = S.entry != null ? S.tokens.length : info.range ? info.range[0] : S.tokens.length;
      const prev = S.tokens[start - 1];
      if (prev && prev.t === 'op' && (prev.v === '+' || prev.v === '-')) {
        // Find the start of the enclosing group
        let b = start - 2, depth = 0;
        for (; b >= 0; b--) {
          const t = S.tokens[b];
          if (t.t === 'rp') depth++;
          else if (t.t === 'lp') { if (depth === 0) break; depth--; }
        }
        const baseToks = S.tokens.slice(b + 1, start - 1);
        if (baseToks.length) base = safeEval(baseToks);
        if (!Number.isFinite(base)) base = null;
      }
    }
    const v = base != null ? (base * info.v) / 100 : info.v / 100;
    replaceOperand(v, wrap(info.s) + '%');
  }

  function memory(action) {
    const v = currentValue();
    if (action === 'mc') S.memory = 0;
    else if (action === 'm+') { S.memory = E.clean(S.memory + v); commitEntry(); }
    else if (action === 'm-') { S.memory = E.clean(S.memory - v); commitEntry(); }
    else if (action === 'mr') { insertConstant(S.memory); }
    store.set('calc.memory', S.memory);
  }

  /* ---------- dispatcher ---------- */
  function press(k) {
    if (/^\d$/.test(k)) inputDigit(k);
    else if (k === '.') inputDot();
    else if (['+', '-', '*', '/'].includes(k)) inputOp(k);
    else if (k === 'xy') inputOp('^');
    else if (k === 'yroot') inputOp('root');
    else if (k === 'EE') inputOp('EE');
    else if (k === '=') equals();
    else if (k === 'ac') clearAll();
    else if (k === 'back') backspace();
    else if (k === 'neg') negate();
    else if (k === '%') percent();
    else if (k === '(') openParen();
    else if (k === ')') closeParen();
    else if (k === 'mc' || k === 'm+' || k === 'm-' || k === 'mr') memory(k);
    else if (k === '2nd') { S.second = !S.second; }
    else if (k === 'rad') { S.deg = !S.deg; store.set('calc.deg', S.deg); }
    else if (k === 'pi') insertConstant(Math.PI, 'π');
    else if (k === 'e') insertConstant(Math.E, 'e');
    else if (k === 'rand') insertConstant(Math.random());
    else if (UNARY[k]) {
      const name = S.second && SECOND[k] ? SECOND[k] : k;
      applyUnary(name);
    }
    render();
  }

  /* ------------------------------------------------------------------ */
  /* Keypad                                                              */
  /* ------------------------------------------------------------------ */
  const BASIC_KEYS = [
    ['back', 'fn', ICON.back, 'Delete'], ['ac', 'fn', 'AC', 'All clear'], ['%', 'fn', '%', 'Percent'], ['/', 'op', '÷', 'Divide'],
    ['7', 'num', '7'], ['8', 'num', '8'], ['9', 'num', '9'], ['*', 'op', '×', 'Multiply'],
    ['4', 'num', '4'], ['5', 'num', '5'], ['6', 'num', '6'], ['-', 'op', '−', 'Subtract'],
    ['1', 'num', '1'], ['2', 'num', '2'], ['3', 'num', '3'], ['+', 'op', '+', 'Add'],
    ['neg', 'num', ICON.plusminus, 'Plus minus'], ['0', 'num', '0'], ['.', 'num', '.', 'Decimal point'], ['=', 'op', '=', 'Equals'],
  ];

  // [key, label, 2nd label, aria]
  const SCI_KEYS = [
    ['(', '('], [')', ')'], ['mc', 'mc', null, 'Memory clear'], ['m+', 'm+', null, 'Memory add'], ['m-', 'm-', null, 'Memory subtract'], ['mr', 'mr', null, 'Memory recall'],
    ['2nd', '2<sup>nd</sup>', null, 'Second functions'], ['x2', 'x<sup>2</sup>', null, 'Square'], ['x3', 'x<sup>3</sup>', null, 'Cube'], ['xy', 'x<sup>y</sup>', null, 'Power'], ['ex', 'e<sup>x</sup>', '2<sup>x</sup>', 'e to the x'], ['10x', '10<sup>x</sup>', null, '10 to the x'],
    ['inv', '<sup>1</sup>/<sub>x</sub>', null, 'Reciprocal'], ['sqrt', '<sup>2</sup>√x', null, 'Square root'], ['cbrt', '<sup>3</sup>√x', null, 'Cube root'], ['yroot', '<sup>y</sup>√x', null, 'Y root of x'], ['ln', 'ln', 'log<sub>2</sub>', 'Natural log'], ['log10', 'log<sub>10</sub>', null, 'Log base 10'],
    ['fact', 'x!', null, 'Factorial'], ['sin', 'sin', 'sin<sup>-1</sup>', 'Sine'], ['cos', 'cos', 'cos<sup>-1</sup>', 'Cosine'], ['tan', 'tan', 'tan<sup>-1</sup>', 'Tangent'], ['e', 'e', null, 'Euler number'], ['EE', 'EE', null, 'Exponent'],
    ['rad', 'Rad', null, 'Toggle radians and degrees'], ['sinh', 'sinh', 'sinh<sup>-1</sup>', 'Hyperbolic sine'], ['cosh', 'cosh', 'cosh<sup>-1</sup>', 'Hyperbolic cosine'], ['tanh', 'tanh', 'tanh<sup>-1</sup>', 'Hyperbolic tangent'], ['pi', 'π', null, 'Pi'], ['rand', 'Rand', null, 'Random number'],
  ];
  const OP_KEY_VALUE = { '/': '/', '*': '*', '-': '-', '+': '+', xy: '^', yroot: 'root', EE: 'EE' };

  function buildKeypad() {
    el.basicGrid.innerHTML = BASIC_KEYS.map(([k, cls, label, aria]) =>
      `<button class="key ${cls}${k === 'neg' || k === 'back' ? ' sm' : ''}" data-key="${esc(k)}"${aria ? ` aria-label="${aria}"` : ''}>${label}</button>`
    ).join('');
    el.sciGrid.innerHTML = SCI_KEYS.map(([k, label, , aria]) =>
      `<button class="key sci" data-key="${esc(k)}"${aria ? ` aria-label="${aria}"` : ''}><span>${label}</span></button>`
    ).join('');

    const onPress = (e) => {
      const btn = e.target.closest('.key');
      if (!btn) return;
      press(btn.dataset.key);
    };
    // Keep focus where it is so mouse clicks don't leave focus rings behind
    el.calc.addEventListener('mousedown', (e) => { if (e.target.closest('.key')) e.preventDefault(); });
    el.basicGrid.addEventListener('click', onPress);
    el.sciGrid.addEventListener('click', onPress);
    // Light haptic feedback where supported
    let held = null;
    const release = () => { if (held) { held.classList.remove('pressed'); held = null; } };
    el.calc.addEventListener('pointerdown', (e) => {
      const key = e.target.closest('.key');
      if (!key) return;
      held = key;
      key.classList.add('pressed');
      if (e.pointerType === 'touch' && navigator.vibrate) navigator.vibrate(6);
    }, { passive: true });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.calc.addEventListener(t, release, { passive: true }));
    window.addEventListener('blur', release);
  }

  function flashKey(k) {
    const btn = el.calc.querySelector(`.key[data-key="${CSS.escape(k)}"]`);
    if (!btn || btn.offsetParent === null) return;
    btn.classList.add('pressed');
    setTimeout(() => btn.classList.remove('pressed'), 120);
  }

  function nudge() {
    el.main.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 220 });
  }

  function bumpDisplay() {
    el.main.classList.remove('bump');
    void el.main.offsetWidth;
    el.main.classList.add('bump');
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */
  function mainText() {
    if (S.error) return 'Error';
    const s = S.entry != null ? formatEntry(S.entry) : E.formatNumber(currentValue());
    return s.replace(/^-/, '−');
  }

  function previewText() {
    if (S.error || S.justEvaluated) return S.preview;
    if (!S.tokens.length) return '';
    const t0 = S.tokens[0];
    if (S.tokens.length === 1 && S.entry == null && t0.t === 'num' && t0.label === E.formatNumber(t0.v)) return '';
    let s = tokensToString(S.tokens);
    if (S.entry != null) s += (lastTok().t === 'lp' ? '' : ' ') + formatEntry(S.entry);
    return s;
  }

  function fitText(node, max, min) {
    node.style.fontSize = max + 'px';
    let size = max;
    while (node.scrollWidth > node.clientWidth + 1 && size > min) {
      size -= 2;
      node.style.fontSize = size + 'px';
    }
  }

  function dispMax() {
    return parseFloat(getComputedStyle(el.calc).getPropertyValue('--disp-size')) || 86;
  }

  function render() {
    const text = mainText();
    el.main.textContent = text;
    el.main.setAttribute('aria-label', text);
    el.preview.textContent = previewText();
    el.main.classList.add('no-anim');
    fitText(el.main, dispMax(), 28);
    requestAnimationFrame(() => el.main.classList.remove('no-anim'));

    const sci = S.mode === 'scientific';
    el.radInd.hidden = !(sci && !S.deg);
    el.memInd.hidden = !(sci && S.memory !== 0);

    const last = lastTok();
    const activeOp = S.entry == null && !S.justEvaluated && last && last.t === 'op' ? last.v : null;
    $$('.key', el.calc).forEach((k) => {
      const key = k.dataset.key;
      if (OP_KEY_VALUE[key]) k.classList.toggle('is-active', OP_KEY_VALUE[key] === activeOp);
    });

    // Scientific labels / toggles
    SCI_KEYS.forEach(([k, label, second]) => {
      if (!second) return;
      const btn = el.sciGrid.querySelector(`[data-key="${CSS.escape(k)}"]`);
      const html = `<span>${S.second ? second : label}</span>`;
      if (btn.innerHTML !== html) btn.innerHTML = html;
    });
    el.sciGrid.querySelector('[data-key="2nd"]').classList.toggle('is-on', S.second);
    el.sciGrid.querySelector('[data-key="rad"] span').textContent = S.deg ? 'Rad' : 'Deg';
    el.sciGrid.querySelector('[data-key="mr"]').classList.toggle('has-mem', S.memory !== 0);

    if (S.mode === 'convert') renderConvert();
  }

  /* ------------------------------------------------------------------ */
  /* Modes & menu                                                        */
  /* ------------------------------------------------------------------ */
  function setMode(mode) {
    const prev = S.mode;
    S.mode = mode;
    store.set('calc.mode', mode);
    el.calc.dataset.mode = mode;
    $$('.mode-item').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
    el.sciWrap.inert = mode !== 'scientific';
    if (mode === 'notes') { showNotesList(); }
    if (prev === 'notes' && mode !== 'notes') saveNotes();
    if (mode === 'convert') ensureRates();
    if (mode !== 'scientific') S.second = false;
    render();
  }

  function openMenu() {
    el.modeMenu.hidden = false;
    el.modeMenu.classList.remove('closing');
    el.menuCatcher.hidden = false;
    el.modeBtn.setAttribute('aria-expanded', 'true');
    const active = el.modeMenu.querySelector('[aria-checked="true"]') || el.modeMenu.querySelector('.mode-item');
    active.focus({ preventScroll: true });
  }
  function closeMenu(focusBtn) {
    if (el.modeMenu.hidden) return;
    el.modeBtn.setAttribute('aria-expanded', 'false');
    el.menuCatcher.hidden = true;
    el.modeMenu.classList.add('closing');
    setTimeout(() => { el.modeMenu.hidden = true; el.modeMenu.classList.remove('closing'); }, 170);
    if (focusBtn) el.modeBtn.focus({ preventScroll: true });
  }
  const menuOpen = () => !el.modeMenu.hidden && !el.modeMenu.classList.contains('closing');

  el.modeBtn.addEventListener('click', () => (menuOpen() ? closeMenu() : openMenu()));
  el.menuCatcher.addEventListener('click', () => closeMenu());
  el.modeMenu.addEventListener('click', (e) => {
    const item = e.target.closest('.mode-item');
    if (!item) return;
    setMode(item.dataset.mode);
    closeMenu(true);
  });
  el.modeMenu.addEventListener('keydown', (e) => {
    const items = $$('.mode-item', el.modeMenu);
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
  });

  // Re-fit the display after the width animation between Basic and Scientific
  el.calc.addEventListener('transitionend', (e) => {
    if (e.target === el.calc && e.propertyName === 'width') render();
  });
  window.addEventListener('resize', () => render());

  /* ------------------------------------------------------------------ */
  /* History                                                             */
  /* ------------------------------------------------------------------ */
  let history = store.get('calc.history', null);
  if (!Array.isArray(history)) {
    const now = Date.now(), H = 36e5, D = 864e5;
    history = [
      { expr: '1,250 × 12', result: 15000, t: now - 0.4 * H },
      { expr: '84.5 + 15.5', result: 100, t: now - 3 * H },
      { expr: '2,400 ÷ 12', result: 200, t: now - 1 * D },
      { expr: '√144', result: 12, t: now - 4 * D },
      { expr: '350 × 1.2', result: 420, t: now - 9 * D },
      { expr: '(45 + 55) × 3', result: 300, t: now - 20 * D },
      { expr: '1,920 − 480', result: 1440, t: now - 45 * D },
      { expr: 'sin(30)', result: 0.5, t: now - 75 * D },
    ].map((h) => ({ id: uid(), ...h }));
    store.set('calc.history', history);
  }

  function addHistory(expr, result) {
    history.unshift({ id: uid(), expr, result, t: Date.now() });
    if (history.length > 300) history.length = 300;
    store.set('calc.history', history);
    if (el.calc.classList.contains('sheet-open')) renderHistory();
  }

  function groupLabel(t, now = new Date()) {
    const d = new Date(t);
    const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const days = Math.round((startOf(now) - startOf(d)) / 864e5);
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    if (days < 7) return 'Previous 7 Days';
    if (days < 30) return 'Previous 30 Days';
    const m = d.toLocaleString('en-US', { month: 'long' });
    return d.getFullYear() === now.getFullYear() ? m : `${m} ${d.getFullYear()}`;
  }

  function groupBy(items, getTime) {
    const groups = [];
    let current = null;
    for (const item of items) {
      const label = groupLabel(getTime(item));
      if (!current || current.label !== label) { current = { label, items: [] }; groups.push(current); }
      current.items.push(item);
    }
    return groups;
  }

  function renderHistory() {
    const sorted = history.slice().sort((a, b) => b.t - a.t);
    el.histEdit.textContent = el.sheet.classList.contains('editing') ? 'Clear' : 'Edit';
    el.histEdit.hidden = !sorted.length;
    if (!sorted.length) {
      el.sheet.classList.remove('editing');
      el.histBody.innerHTML = `<div class="hist-empty">${ICON.clock}No History</div>`;
      return;
    }
    el.histBody.innerHTML = groupBy(sorted, (h) => h.t).map((g) => `
      <section class="hist-group">
        <h4>${esc(g.label)}</h4>
        <ul class="hist-list">
          ${g.items.map((h) => `
            <li class="hist-row" data-id="${h.id}">
              <button class="hist-del" data-del="${h.id}" aria-label="Delete ${esc(h.expr)}" tabindex="-1">${ICON.minus}</button>
              <button class="hist-item" data-id="${h.id}" title="Use this result">
                <div class="hist-expr">${esc(h.expr)}</div>
                <div class="hist-res">${esc(E.formatNumber(h.result).replace(/^-/, '−'))}</div>
              </button>
            </li>`).join('')}
        </ul>
      </section>`).join('');
  }

  function openSheet() {
    closeMenu();
    renderHistory();
    el.calc.classList.add('sheet-open');
    el.sheet.setAttribute('aria-hidden', 'false');
    el.histBody.scrollTop = 0;
    setTimeout(() => el.histDone.focus({ preventScroll: true }), 50);
  }
  function closeSheet() {
    el.calc.classList.remove('sheet-open');
    el.sheet.classList.remove('editing');
    el.sheet.setAttribute('aria-hidden', 'true');
    el.sheet.style.transform = '';
    el.historyBtn.focus({ preventScroll: true });
  }
  const sheetOpen = () => el.calc.classList.contains('sheet-open');

  el.historyBtn.addEventListener('click', openSheet);
  el.sheetBackdrop.addEventListener('click', closeSheet);
  el.histDone.addEventListener('click', () => {
    if (el.sheet.classList.contains('editing')) { el.sheet.classList.remove('editing'); renderHistory(); }
    else closeSheet();
  });
  el.histEdit.addEventListener('click', () => {
    if (el.sheet.classList.contains('editing')) {
      history = [];
      store.set('calc.history', history);
      el.sheet.classList.remove('editing');
      renderHistory();
      return;
    }
    el.sheet.classList.add('editing');
    renderHistory();
  });
  el.histBody.addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const id = del.dataset.del;
      const row = del.closest('.hist-row');
      row.classList.add('removing');
      setTimeout(() => {
        history = history.filter((h) => h.id !== id);
        store.set('calc.history', history);
        renderHistory();
      }, 220);
      return;
    }
    const item = e.target.closest('.hist-item');
    if (!item || el.sheet.classList.contains('editing')) return;
    const h = history.find((x) => x.id === item.dataset.id);
    if (!h) return;
    clearAll();
    S.result = h.result;
    S.preview = h.expr;
    S.justEvaluated = true;
    if (S.mode === 'notes') setMode('basic');
    closeSheet();
    render();
    bumpDisplay();
  });

  // Drag-to-dismiss
  (() => {
    let startY = 0, dy = 0, dragging = false;
    el.sheetGrab.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true; startY = e.clientY; dy = 0;
      el.sheet.classList.add('dragging');
      el.sheetGrab.setPointerCapture(e.pointerId);
    });
    el.sheetGrab.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      dy = Math.max(0, e.clientY - startY);
      el.sheet.style.transform = `translateY(${dy}px)`;
      el.sheetBackdrop.style.opacity = String(Math.max(0, 1 - dy / 400));
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      el.sheet.classList.remove('dragging');
      el.sheet.style.transform = '';
      el.sheetBackdrop.style.opacity = '';
      if (dy > 110) closeSheet();
    };
    el.sheetGrab.addEventListener('pointerup', end);
    el.sheetGrab.addEventListener('pointercancel', end);
  })();

  /* ------------------------------------------------------------------ */
  /* Converter                                                           */
  /* ------------------------------------------------------------------ */
  const CURRENCIES = {
    USD: ['US Dollar', 1], EUR: ['Euro', 0.92], GBP: ['British Pound', 0.79], JPY: ['Japanese Yen', 150.5],
    CNY: ['Chinese Yuan', 7.2], CAD: ['Canadian Dollar', 1.37], AUD: ['Australian Dollar', 1.52], CHF: ['Swiss Franc', 0.88],
    INR: ['Indian Rupee', 84.2], KRW: ['South Korean Won', 1385], SGD: ['Singapore Dollar', 1.34], HKD: ['Hong Kong Dollar', 7.79],
    NZD: ['New Zealand Dollar', 1.66], SEK: ['Swedish Krona', 10.6], NOK: ['Norwegian Krone', 10.9], DKK: ['Danish Krone', 6.87],
    PLN: ['Polish Złoty', 4.0], MXN: ['Mexican Peso', 18.4], BRL: ['Brazilian Real', 5.6], ZAR: ['South African Rand', 18.1],
    TRY: ['Turkish Lira', 34.3], AED: ['UAE Dirham', 3.6725], SAR: ['Saudi Riyal', 3.75],
  };
  const UNITS = {
    length: {
      mm: ['Millimetres', 0.001], cm: ['Centimetres', 0.01], m: ['Metres', 1], km: ['Kilometres', 1000],
      in: ['Inches', 0.0254], ft: ['Feet', 0.3048], yd: ['Yards', 0.9144], mi: ['Miles', 1609.344], nmi: ['Nautical miles', 1852],
    },
    weight: {
      mg: ['Milligrams', 1e-6], g: ['Grams', 0.001], kg: ['Kilograms', 1], t: ['Tonnes', 1000],
      oz: ['Ounces', 0.028349523125], lb: ['Pounds', 0.45359237], st: ['Stone', 6.35029318],
    },
    temperature: { '°C': ['Celsius'], '°F': ['Fahrenheit'], K: ['Kelvin'] },
  };
  const CATS = [['currency', 'Currency'], ['length', 'Length'], ['weight', 'Weight'], ['temperature', 'Temp']];

  const conv = Object.assign({
    cat: 'currency',
    from: { currency: 'EUR', length: 'km', weight: 'kg', temperature: '°C' },
    to: { currency: 'GBP', length: 'mi', weight: 'lb', temperature: '°F' },
  }, store.get('calc.conv', {}));
  const rates = { ...Object.fromEntries(Object.entries(CURRENCIES).map(([k, [, r]]) => [k, r])) };
  let ratesInfo = 'Indicative rates';

  const cvEl = {
    cats: $('#convCats'), from: $('#fromUnit'), to: $('#toUnit'), fromLabel: $('#fromLabel'), toLabel: $('#toLabel'),
    fromVal: $('#convFrom'), toVal: $('#convTo'), swap: $('#convSwap'), note: $('#convNote'),
  };

  function unitsFor(cat) {
    if (cat === 'currency') return Object.fromEntries(Object.entries(CURRENCIES).map(([k, [n]]) => [k, n]));
    return Object.fromEntries(Object.entries(UNITS[cat]).map(([k, [n]]) => [k, n]));
  }

  function buildConverter() {
    cvEl.cats.innerHTML = CATS.map(([k, n]) => `<button class="conv-cat" role="tab" data-cat="${k}" aria-selected="${conv.cat === k}">${n}</button>`).join('');
    cvEl.cats.addEventListener('click', (e) => {
      const b = e.target.closest('.conv-cat');
      if (!b) return;
      conv.cat = b.dataset.cat;
      saveConv();
      fillUnitSelects();
      render();
    });
    cvEl.from.addEventListener('change', () => { conv.from[conv.cat] = cvEl.from.value; saveConv(); render(); });
    cvEl.to.addEventListener('change', () => { conv.to[conv.cat] = cvEl.to.value; saveConv(); render(); });
    cvEl.swap.addEventListener('click', () => {
      const c = conv.cat;
      const out = convertValue(currentValue());
      [conv.from[c], conv.to[c]] = [conv.to[c], conv.from[c]];
      saveConv();
      fillUnitSelects();
      // Carry the converted value across, like the native app
      if (Number.isFinite(out) && !S.error && currentValue() !== 0) {
        clearAll();
        S.result = E.clean(out);
        S.justEvaluated = true;
      }
      cvEl.swap.classList.toggle('spin');
      render();
    });
    fillUnitSelects();
  }

  function fillUnitSelects() {
    const units = unitsFor(conv.cat);
    const opts = Object.entries(units).map(([k, n]) => `<option value="${esc(k)}">${esc(k)} — ${esc(n)}</option>`).join('');
    cvEl.from.innerHTML = opts;
    cvEl.to.innerHTML = opts;
    if (!(conv.from[conv.cat] in units)) conv.from[conv.cat] = Object.keys(units)[0];
    if (!(conv.to[conv.cat] in units)) conv.to[conv.cat] = Object.keys(units)[1];
    cvEl.from.value = conv.from[conv.cat];
    cvEl.to.value = conv.to[conv.cat];
    $$('.conv-cat', cvEl.cats).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.cat === conv.cat)));
  }

  const saveConv = () => store.set('calc.conv', conv);

  function convertValue(v) {
    const { cat } = conv;
    const from = conv.from[cat], to = conv.to[cat];
    if (cat === 'currency') return (v / rates[from]) * rates[to];
    if (cat === 'temperature') {
      const c = from === '°C' ? v : from === '°F' ? ((v - 32) * 5) / 9 : v - 273.15;
      return to === '°C' ? c : to === '°F' ? (c * 9) / 5 + 32 : c + 273.15;
    }
    const u = UNITS[cat];
    return (v * u[from][1]) / u[to][1];
  }

  function formatConverted(v) {
    if (!Number.isFinite(v)) return 'Error';
    if (conv.cat === 'currency') {
      const abs = Math.abs(v);
      const digits = abs !== 0 && abs < 1 ? 4 : 2;
      if (abs >= 1e15) return E.formatNumber(v);
      return new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits }).format(v);
    }
    const abs = Math.abs(v);
    if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) return E.formatNumber(v);
    return new Intl.NumberFormat('en-US', { maximumSignificantDigits: 10 }).format(E.clean(v));
  }

  function renderConvert() {
    const c = conv.cat;
    cvEl.fromLabel.textContent = conv.from[c];
    cvEl.toLabel.textContent = conv.to[c];
    const fromText = mainText();
    cvEl.fromVal.textContent = fromText;
    cvEl.toVal.textContent = S.error ? '—' : formatConverted(convertValue(currentValue())).replace(/^-/, '−');
    cvEl.note.textContent = c === 'currency' ? ratesInfo : '';
    const max = window.innerWidth <= 520 ? 38 : 46;
    fitText(cvEl.fromVal, max, 20);
    fitText(cvEl.toVal, max, 20);
  }

  let ratesRequested = false;
  function ensureRates() {
    if (ratesRequested) return;
    ratesRequested = true;
    const cached = store.get('calc.rates', null);
    if (cached && Date.now() - cached.fetched < 12 * 36e5) { applyRates(cached); return; }
    fetch('https://open.er-api.com/v6/latest/USD')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => {
        if (d.result !== 'success' || !d.rates) throw new Error('bad rates');
        const data = { rates: d.rates, updated: (d.time_last_update_unix || Date.now() / 1000) * 1000, fetched: Date.now() };
        store.set('calc.rates', data);
        applyRates(data);
        render();
      })
      .catch(() => { ratesInfo = 'Indicative rates · offline'; render(); });
  }
  function applyRates(data) {
    for (const k of Object.keys(CURRENCIES)) if (data.rates[k]) rates[k] = data.rates[k];
    const d = new Date(data.updated);
    ratesInfo = `Live rates · updated ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  }

  /* ------------------------------------------------------------------ */
  /* Maths Notes                                                         */
  /* ------------------------------------------------------------------ */
  const nEl = {
    listView: $('#notesListView'), editorView: $('#noteEditorView'), scroll: $('#notesScroll'), count: $('#notesCount'),
    search: $('#notesSearch'), mic: $('#micBtn'), compose: $('#composeBtn'),
    back: $('#noteBack'), del: $('#noteDelete'), date: $('#noteDate'),
    input: $('#noteInput'), mirror: $('#noteMirror'), editorScroll: $('#editorScroll'),
  };

  let notes = store.get('calc.notes', null);
  if (!Array.isArray(notes)) {
    const now = Date.now();
    notes = [
      { id: uid(), updated: now - 50 * 6e4, text: 'Quick sums\n500 * 10 =\n1,250 + 380 − 99 =\n15% of 240 =\n√144 + 2^5 =' },
      { id: uid(), updated: now - 2 * 864e5, text: 'Weekend trip budget\nflights = 420\nhotel = 3 × 145\nfood = 35 × 4\ntotal = flights + hotel + food =\nper person = total / 2 =' },
    ];
    store.set('calc.notes', notes);
  }
  let openNoteId = null;

  const NOTE_FNS = {
    sin: (x) => snap(Math.sin(toRad(x))), cos: (x) => snap(Math.cos(toRad(x))), tan: (x) => snap(Math.tan(toRad(x))),
    asin: (x) => fromRad(Math.asin(x)), acos: (x) => fromRad(Math.acos(x)), atan: (x) => fromRad(Math.atan(x)),
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    sqrt: (x) => (x < 0 ? NaN : Math.sqrt(x)), cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    ln: (x) => Math.log(x), log: (x) => Math.log10(x), log10: (x) => Math.log10(x), log2: (x) => Math.log2(x),
    round: Math.round, floor: Math.floor, ceil: Math.ceil,
  };

  function evalNoteExpr(src, vars) {
    const sym = (src.match(/[$£€¥]/) || [''])[0];
    const body = src.replace(/[$£€¥]/g, '').trim();
    if (!body) return null;
    try {
      const v = E.clean(E.evaluate(E.tokenize(body, { vars, fns: NOTE_FNS }), NOTE_FNS));
      if (!Number.isFinite(v)) return null;
      const formatted = E.formatNumber(v);
      return { value: v, text: sym ? (v < 0 ? '-' + sym + formatted.slice(1) : sym + formatted) : formatted };
    } catch {
      return null;
    }
  }

  /** Returns one result string (or null) per line of the note. */
  function solveNote(text) {
    const vars = {};
    return text.split('\n').map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return null;
      const assignRe = /^([A-Za-z_][\w ]*?)\s*=\s*([^=]+)$/;
      if (/=\s*$/.test(trimmed)) {
        let body = trimmed.replace(/=\s*$/, '');
        let name = null;
        const m = assignRe.exec(body);
        if (m) { name = m[1]; body = m[2]; }
        if (body.includes('=')) return null;
        const r = evalNoteExpr(body, vars);
        if (!r) return null;
        if (name) vars[varKey(name)] = r.value;
        return r.text;
      }
      const m = assignRe.exec(trimmed);
      if (m) {
        const r = evalNoteExpr(m[2], vars);
        if (r) vars[varKey(m[1])] = r.value;
      }
      return null;
    });
  }
  // "per person" → "per_person"; expressions can reference it as per_person or perperson
  const varKey = (name) => name.trim().toLowerCase().replace(/\s+/g, '_');

  function noteTitle(n) {
    const first = n.text.split('\n').find((l) => l.trim());
    return first ? first.trim() : 'New Note';
  }
  function notePreview(n) {
    const lines = n.text.split('\n').filter((l) => l.trim());
    return lines[1] ? lines[1].trim() : 'No additional text';
  }
  function noteDate(t) {
    const d = new Date(t), now = new Date();
    if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    const days = (now - d) / 864e5;
    if (days < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }

  function renderNotesList() {
    const q = nEl.search.value.trim().toLowerCase();
    nEl.count.textContent = `${notes.length} ${notes.length === 1 ? 'Note' : 'Notes'}`;
    const list = notes.slice().sort((a, b) => b.updated - a.updated).filter((n) => !q || n.text.toLowerCase().includes(q));
    if (!list.length) {
      nEl.scroll.innerHTML = `<div class="notes-empty">${q ? 'No results' : 'No Maths Notes yet.<br>Tap the compose button to start.'}</div>`;
      return;
    }
    nEl.scroll.innerHTML = groupBy(list, (n) => n.updated).map((g) => `
      <section class="notes-group">
        <h4>${esc(g.label)}</h4>
        <div class="notes-card">
          ${g.items.map((n) => `
            <button class="note-item" data-id="${n.id}">
              <div class="note-title">${esc(noteTitle(n))}</div>
              <div class="note-meta"><span>${esc(noteDate(n.updated))}</span><span class="prev">${esc(notePreview(n))}</span></div>
            </button>`).join('')}
        </div>
      </section>`).join('');
  }

  function showNotesList() {
    openNoteId = null;
    nEl.editorView.hidden = true;
    nEl.listView.hidden = false;
    renderNotesList();
  }

  function openNote(id) {
    const n = notes.find((x) => x.id === id);
    if (!n) return;
    openNoteId = id;
    nEl.listView.hidden = true;
    nEl.editorView.hidden = false;
    nEl.input.value = n.text;
    nEl.date.textContent = noteDate(n.updated);
    renderMirror();
    nEl.editorScroll.scrollTop = 0;
    requestAnimationFrame(() => {
      nEl.input.focus({ preventScroll: true });
      const end = n.text.length;
      nEl.input.setSelectionRange(end, end);
      autosize();
    });
  }

  function autosize() {
    nEl.input.style.height = 'auto';
    nEl.input.style.height = nEl.input.scrollHeight + 'px';
  }

  function renderMirror() {
    const text = nEl.input.value;
    const results = solveNote(text);
    nEl.mirror.innerHTML = text.split('\n').map((line, i) =>
      esc(line) + (results[i] ? `<span class="note-res">${/\s$/.test(line) ? '' : ' '}${esc(results[i])}</span>` : '')
    ).join('\n') + '\n';
    autosize();
  }

  let saveTimer = 0;
  function saveNotes() {
    clearTimeout(saveTimer);
    store.set('calc.notes', notes);
  }

  nEl.input.addEventListener('input', () => {
    const n = notes.find((x) => x.id === openNoteId);
    if (n) { n.text = nEl.input.value; n.updated = Date.now(); }
    renderMirror();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNotes, 400);
  });
  nEl.editorScroll.addEventListener('click', (e) => { if (e.target === nEl.editorScroll) nEl.input.focus(); });
  nEl.scroll.addEventListener('click', (e) => {
    const item = e.target.closest('.note-item');
    if (item) openNote(item.dataset.id);
  });
  nEl.compose.addEventListener('click', () => {
    const n = { id: uid(), text: '', updated: Date.now() };
    notes.push(n);
    nEl.search.value = '';
    openNote(n.id);
  });
  nEl.back.addEventListener('click', () => {
    notes = notes.filter((n) => n.text.trim() || n.id !== openNoteId);
    saveNotes();
    showNotesList();
  });
  nEl.del.addEventListener('click', () => {
    notes = notes.filter((n) => n.id !== openNoteId);
    saveNotes();
    showNotesList();
  });
  nEl.search.addEventListener('input', renderNotesList);
  nEl.search.addEventListener('keydown', (e) => { if (e.key === 'Escape') { nEl.search.value = ''; renderNotesList(); } });

  // Voice search
  (() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec = null;
    if (!SR) nEl.mic.title = 'Voice search is not supported in this browser';
    nEl.mic.addEventListener('click', (e) => {
      e.preventDefault();
      if (!SR) {
        nEl.mic.classList.remove('shake'); void nEl.mic.offsetWidth; nEl.mic.classList.add('shake');
        return;
      }
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = navigator.language || 'en-US';
      rec.interimResults = true;
      rec.onresult = (ev) => {
        nEl.search.value = Array.from(ev.results).map((r) => r[0].transcript).join('');
        renderNotesList();
      };
      rec.onend = () => { nEl.mic.classList.remove('listening'); rec = null; };
      rec.onerror = rec.onend;
      nEl.mic.classList.add('listening');
      rec.start();
    });
  })();

  /* ------------------------------------------------------------------ */
  /* Keyboard                                                            */
  /* ------------------------------------------------------------------ */
  const KEYMAP = {
    Enter: '=', '=': '=', Backspace: 'back', Escape: 'ac', Delete: 'ac', c: 'ac', C: 'ac',
    '+': '+', '-': '-', '*': '*', x: '*', X: '*', '/': '/', '%': '%', '.': '.', ',': '.',
    '(': '(', ')': ')', '^': 'xy', '!': 'fact', p: 'pi', s: 'sin', o: 'cos', t: 'tan', l: 'ln', r: 'sqrt', n: 'neg',
  };
  const SCI_ONLY = new Set(['xy', 'fact', 'pi', 'sin', 'cos', 'tan', 'ln', 'sqrt']);

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape' && sheetOpen()) { e.preventDefault(); closeSheet(); return; }
    if (e.key === 'Escape' && menuOpen()) { e.preventDefault(); closeMenu(true); return; }
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (S.mode === 'notes' || sheetOpen() || menuOpen()) return;
    // Let Enter/Space activate a focused button that isn't a calculator key
    if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('button:not(.key)')) return;

    let k = /^\d$/.test(e.key) ? e.key : KEYMAP[e.key];
    if (!k) return;
    if (SCI_ONLY.has(k) && S.mode !== 'scientific') return;
    e.preventDefault();
    flashKey(k);
    press(k);
  });

  /* ------------------------------------------------------------------ */
  /* Theme                                                               */
  /* ------------------------------------------------------------------ */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const dark = theme === 'dark';
    el.themeSwitch.setAttribute('aria-checked', String(dark));
    el.themeLabel.textContent = dark ? 'Dark' : 'Light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? '#000000' : '#F2F2F7';
  }
  el.themeSwitch.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('calc.theme', next);
    applyTheme(next);
  });

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  buildKeypad();
  buildConverter();
  setMode(S.mode);
  // Make :active styles work on iOS Safari
  document.addEventListener('touchstart', () => {}, { passive: true });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(render);
})();
