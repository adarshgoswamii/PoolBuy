const fs = require('node:fs');
const assert = require('node:assert/strict');
const php = fs.readFileSync('upload/extension/poolbuy/catalog/controller/nearby.php','utf8');
const java = fs.readFileSync('backend/src/main/java/app/poolbuy/nearby/NearbyController.java','utf8');
const catalog = php.split('$catalog = [')[1].split('];')[0];
const items = Array.from(catalog.matchAll(/=>\s*\[([^\]]+)\]/g))
  .flatMap(row => Array.from(row[1].matchAll(/'([^']+)'/g), match => match[1]));
const allowed = java.split('ITEMS = Set.of(')[1].split(');')[0];
const api = Array.from(allowed.matchAll(/"([^"]+)"/g), match => match[1]);
assert.ok(items.length > 0);
assert.deepEqual(api.sort(), items.sort());
console.log('Matched nearby catalogue entries:', items.length);
const spec = require('./nearby.openapi.json');
assert.deepEqual(spec.components.schemas.Selection.properties.item.enum.sort(), items);
