const test = require('node:test');
const assert = require('node:assert');

// util.js não precisa de banco; apenas do dotenv (instalado com npm install).
const { splitCents, addMonths, date, cents } = require('../src/services/util');

test('parcelas somam o total, com a sobra na última', () => {
  assert.deepStrictEqual(splitCents(10000, 3), [3333, 3333, 3334]);
  assert.strictEqual(splitCents(99999, 7).reduce((a, b) => a + b), 99999);
});
test('vencimentos mensais respeitam meses curtos', () => {
  assert.strictEqual(addMonths('2027-01-31', 1), '2027-02-28');
  assert.strictEqual(addMonths('2027-01-31', 2), '2027-03-31');
  assert.strictEqual(addMonths('2027-12-10', 1), '2028-01-10');
});
test('rejeita datas e valores inválidos', () => {
  assert.throws(() => date('2027-02-30'));
  assert.throws(() => cents(10.5));
  assert.throws(() => cents(0));
});
