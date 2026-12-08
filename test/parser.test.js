const assert = require('assert');
const fs = require('fs');
const path = require('path');
const P = require('../parser.js');
const read = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');

let r = P.parsePriceList(read('price1.txt'));
assert.deepStrictEqual(r.skipped, [], 'skipped: ' + r.skipped.join(' | '));
const find = (rows, model, color, dist) => rows.find(x => x.model === model && x.color === color && (!dist || x.dist === dist));

assert.ok(find(r.rows, 'Samsung A17 5G 4/128GB (A176)', 'Grey', 'EU'));
assert.strictEqual(find(r.rows, 'Samsung A17 5G 4/128GB (A176)', 'Blue').price, 164);
assert.strictEqual(find(r.rows, 'Samsung S26 Ultra 512GB (S948)', 'Blue').price, 1037);
assert.strictEqual(find(r.rows, 'Samsung Fold 8 256GB (F971)', 'Lavender').price, 1152);
assert.strictEqual(find(r.rows, 'Samsung Fold 8 256GB (F971)', 'Cream').price, 1163);
assert.ok(find(r.rows, 'Samsung A57 5G 8/256GB (A576)', 'Icy Blue'));
assert.ok(find(r.rows, 'Samsung Galaxy Buds FE (R420)', 'Black'));
assert.ok(find(r.rows, 'Pixel 11 Pro 12/256GB', 'Obsidian'));
assert.ok(find(r.rows, 'Motorola G67 5G 8/128GB', 'Arctic Seal'));
assert.ok(find(r.rows, 'Redmi 17 4G 4/128GB', 'Purple'));
assert.ok(find(r.rows, 'Xiaomi 15 12/512GB', 'Green'));
assert.strictEqual(find(r.rows, 'Samsung A06 4G 4/64GB (A065)', 'Black').dist, 'NON EU');
assert.strictEqual(find(r.rows, 'Samsung A17 4G 4/128GB (A175)', 'Black').dist, 'NON EU');
assert.strictEqual(r.rows.length, 24);

r = P.parsePriceList(read('price2.txt'));
assert.deepStrictEqual(r.skipped, []);
assert.strictEqual(find(r.rows, 'iPhone 16 128GB (Indian spec)', 'Ultramarine', 'NON EU').price, 659);
assert.strictEqual(find(r.rows, 'iPhone 18 Pro Max 256GB (USA spec)', 'Glacier').price, 1330);
assert.strictEqual(find(r.rows, 'AirPods 5 MKFW4ZM/A', '').price, 114);
assert.strictEqual(find(r.rows, 'AirPods 5 MKFT4ZM/A (charging case)', '').price, 132);
assert.strictEqual(find(r.rows, 'Samsung A57 5G 8/256GB (A576)', 'Icyblue').price, 368);

// ключи: icy blue == icyblue, gray == grey
assert.strictEqual(P.variantKey('Samsung A57 5G 8/256GB (A576)', 'EU', 'Icy Blue'), P.variantKey('Samsung A57 5G 8/256GB (A576)', 'EU', 'Icyblue'));
assert.strictEqual(P.variantKey('Samsung A17', 'EU', 'Gray'), P.variantKey('Samsung A17', 'EU', 'Grey'));

// свободный формат пользователя
r = P.parsePriceList('Samsung A17 grey blue red 145\nNON EU\nSamsung A16 4/128 Black/Blue 120€');
assert.deepStrictEqual(r.rows.map(x => x.color), ['Grey', 'Blue', 'Red', 'Black', 'Blue']);
assert.strictEqual(r.rows[0].model, 'Samsung A17');
assert.strictEqual(r.rows[0].dist, 'EU');
assert.strictEqual(r.rows[3].dist, 'NON EU');
assert.strictEqual(r.rows[3].model, 'Samsung A16 4/128');

assert.strictEqual(P.parseNumber('1 037'), 1037);
assert.strictEqual(P.parseNumber('1.099,50'), 1099.5);
assert.strictEqual(P.parseNumber('145,5'), 145.5);
console.log('OK — все тесты парсера прошли');
