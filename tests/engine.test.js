const test = require('node:test');
const assert = require('node:assert');
const E = require('../engine.js');

const calc = (s, vars = {}, fns = { sqrt: Math.sqrt }) => E.clean(E.evaluate(E.tokenize(s, { vars, fns }), fns));

test('precedence and associativity', () => {
  assert.strictEqual(calc('2 + 3 * 4'), 14);
  assert.strictEqual(calc('(2 + 3) * 4'), 20);
  assert.strictEqual(calc('2 ^ 3 ^ 2'), 512);
  assert.strictEqual(calc('-2 ^ 2'), -4);
  assert.strictEqual(calc('2 ^ -1'), 0.5);
  assert.strictEqual(calc('0.1 + 0.2'), 0.3);
});

test('implicit multiplication, auto-closed parens, aliases', () => {
  assert.strictEqual(calc('2(3 + 4'), 14);
  assert.strictEqual(calc('6 ÷ 3 × 2 − 1'), 3);
  assert.strictEqual(calc('5 x 3'), 15);
  assert.strictEqual(calc('1,250 + 380'), 1630);
});

test('percent and factorial', () => {
  assert.strictEqual(calc('200 + 10%'), 220);
  assert.strictEqual(calc('200 - 10%'), 180);
  assert.strictEqual(calc('15% of 240'), 36);
  assert.strictEqual(calc('5!'), 120);
  assert.strictEqual(calc('√144 + 2^5'), 44);
});

test('variables and errors', () => {
  assert.strictEqual(calc('a * b', { a: 3, b: 4 }), 12);
  assert.ok(Number.isNaN(calc('1 / 0')));
  assert.throws(() => calc('foo + 1'));
  assert.throws(() => calc('2 +'));
});

test('formatting', () => {
  assert.strictEqual(E.formatNumber(5000), '5,000');
  assert.strictEqual(E.formatNumber(1e20), '1e20');
  assert.strictEqual(E.formatNumber(-0.5), '-0.5');
  assert.strictEqual(E.formatNumber(NaN), 'Error');
});
