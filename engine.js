/*
 * Better Calculator — expression engine
 * A small, safe (no eval) tokenizer + recursive-descent evaluator shared by
 * the keypad (Basic / Scientific / Convert) and Maths Notes.
 *
 * Token shapes:
 *   { t: 'num', v: Number, label?: String }
 *   { t: 'op',  v: '+' | '-' | '*' | '/' | '^' | 'root' | 'EE' }
 *   { t: 'lp' } / { t: 'rp' }
 *   { t: 'fn',  v: String }        prefix function, e.g. sin, sqrt
 *   { t: 'post', v: '%' | '!' }    postfix operator
 */
(function (global) {
  'use strict';

  const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4, root: 4, EE: 5 };
  const RIGHT_ASSOC = { '^': true, root: true, EE: true };

  function gamma(z) {
    if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
    z -= 1;
    const c = [
      0.99999999999980993, 676.5203681218851, -1259.1392167224028,
      771.32342877765313, -176.61502916214059, 12.507343278686905,
      -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
    ];
    let x = c[0];
    for (let i = 1; i < 9; i++) x += c[i] / (z + i);
    const t = z + 7.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
  }

  function factorial(n) {
    if (Number.isInteger(n)) {
      if (n < 0) return NaN;
      if (n > 170) return Infinity;
      let r = 1;
      for (let i = 2; i <= n; i++) r *= i;
      return r;
    }
    return gamma(n + 1);
  }

  function nthRoot(x, n) {
    if (n === 0) return NaN;
    if (x < 0 && Number.isInteger(n) && Math.abs(n) % 2 === 1) return -Math.pow(-x, 1 / n);
    return Math.pow(x, 1 / n);
  }

  function binary(op, a, b) {
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? NaN : a / b;
      case '^': return Math.pow(a, b);
      case 'root': return nthRoot(a, b);
      case 'EE': return a * Math.pow(10, b);
      default: throw new Error('Unknown operator ' + op);
    }
  }

  function evaluate(tokens, fns) {
    fns = fns || {};
    let pos = 0;
    const peek = () => tokens[pos];

    // Is tokens[start, end) exactly "<num> %" or "( … ) %"?
    function isPercentOperand(start, end) {
      const last = tokens[end - 1];
      if (!last || last.t !== 'post' || last.v !== '%') return false;
      if (end - start === 2 && tokens[start].t === 'num') return true;
      if (tokens[start] && tokens[start].t === 'lp') {
        let depth = 0;
        for (let i = start; i < end - 1; i++) {
          if (tokens[i].t === 'lp') depth++;
          else if (tokens[i].t === 'rp') {
            depth--;
            if (depth === 0) return i === end - 2;
          }
        }
      }
      return false;
    }

    function parseExpr(minPrec) {
      let left = parseUnary();
      for (;;) {
        const tok = peek();
        if (!tok) break;
        let op;
        if (tok.t === 'op') op = tok.v;
        else if (tok.t === 'num' || tok.t === 'lp' || tok.t === 'fn') op = '*'; // implicit ×
        else break;
        const prec = PREC[op];
        if (prec < minPrec) break;
        if (tok.t === 'op') pos++;
        const start = pos;
        let right = parseExpr(RIGHT_ASSOC[op] ? prec : prec + 1);
        // "200 + 10%" → 220 (percentage of the left-hand side)
        if ((op === '+' || op === '-') && isPercentOperand(start, pos)) right = left * right;
        left = binary(op, left, right);
      }
      return left;
    }

    function parseUnary() {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end of expression');
      if (tok.t === 'op' && (tok.v === '-' || tok.v === '+')) {
        pos++;
        const v = parseExpr(PREC['^']); // -2^2 = -4
        return tok.v === '-' ? -v : v;
      }
      return parsePostfix(parsePrimary());
    }

    function parsePrimary() {
      const tok = tokens[pos++];
      if (!tok) throw new Error('Unexpected end of expression');
      if (tok.t === 'num') return tok.v;
      if (tok.t === 'lp') {
        const v = parseExpr(1);
        if (peek() && peek().t === 'rp') pos++; // missing ")" is auto-closed
        return v;
      }
      if (tok.t === 'fn') {
        const fn = fns[tok.v];
        if (!fn) throw new Error('Unknown function ' + tok.v);
        const next = peek();
        const arg = next && next.t === 'op' && (next.v === '-' || next.v === '+')
          ? parseUnary()
          : parsePostfix(parsePrimary());
        return fn(arg);
      }
      throw new Error('Unexpected token');
    }

    function parsePostfix(v) {
      while (peek() && peek().t === 'post') {
        const p = tokens[pos++].v;
        v = p === '%' ? v / 100 : factorial(v);
      }
      return v;
    }

    if (!tokens.length) throw new Error('Empty expression');
    const result = parseExpr(1);
    if (pos < tokens.length) throw new Error('Unexpected token');
    return result;
  }

  const OP_ALIASES = {
    '+': '+', '-': '-', '−': '-', '–': '-', '*': '*', '×': '*', '·': '*', '/': '/', '÷': '/', '^': '^',
  };

  function tokenize(src, ctx) {
    const vars = (ctx && ctx.vars) || {};
    const fns = (ctx && ctx.fns) || {};
    const out = [];
    let i = 0;
    const prevIsValue = () => {
      const p = out[out.length - 1];
      return p && (p.t === 'num' || p.t === 'rp' || p.t === 'post');
    };
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      const rest = src.slice(i);
      const num = /^(\d{1,3}(,\d{3})+(\.\d*)?|\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?/i.exec(rest);
      if (num) {
        out.push({ t: 'num', v: parseFloat(num[0].replace(/,/g, '')) });
        i += num[0].length;
        continue;
      }
      if (rest.startsWith('**')) { out.push({ t: 'op', v: '^' }); i += 2; continue; }
      if (OP_ALIASES[c]) { out.push({ t: 'op', v: OP_ALIASES[c] }); i++; continue; }
      if (c === '%' || c === '!') { out.push({ t: 'post', v: c }); i++; continue; }
      if (c === '(' || c === '[') { out.push({ t: 'lp' }); i++; continue; }
      if (c === ')' || c === ']') { out.push({ t: 'rp' }); i++; continue; }
      if (c === '√') { out.push({ t: 'fn', v: 'sqrt' }); i++; continue; }
      if (c === '∛') { out.push({ t: 'fn', v: 'cbrt' }); i++; continue; }
      if (c === 'π') { out.push({ t: 'num', v: Math.PI }); i++; continue; }
      const id = /^[a-zA-Z_][a-zA-Z0-9_]*/.exec(rest);
      if (id) {
        const name = id[0].toLowerCase();
        i += id[0].length;
        if ((name === 'x' || name === 'of') && !(name in vars) && prevIsValue()) {
          out.push({ t: 'op', v: '*' });
        } else if (name in vars) {
          out.push({ t: 'num', v: vars[name] });
        } else if (fns[name]) {
          out.push({ t: 'fn', v: name });
        } else if (name === 'pi') {
          out.push({ t: 'num', v: Math.PI });
        } else if (name === 'e') {
          out.push({ t: 'num', v: Math.E });
        } else {
          throw new Error('Unknown name ' + name);
        }
        continue;
      }
      throw new Error('Unexpected character ' + c);
    }
    return out;
  }

  const fmtCache = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 15 });

  /** Remove binary floating point noise (0.1 + 0.2 → 0.3). */
  function clean(v) {
    if (!Number.isFinite(v)) return v;
    const r = parseFloat(v.toPrecision(15));
    return Object.is(r, -0) ? 0 : r;
  }

  function formatNumber(v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return 'Error';
    if (v === 0) return '0';
    const abs = Math.abs(v);
    if (abs >= 1e15 || abs < 1e-9) {
      const [m, e] = v.toExponential(9).split('e');
      return m.replace(/\.?0+$/, '') + 'e' + e.replace('+', '');
    }
    return fmtCache.format(clean(v));
  }

  const api = { evaluate, tokenize, factorial, nthRoot, gamma, clean, formatNumber };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.CalcEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
