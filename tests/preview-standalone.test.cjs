const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('prévia de arquivo único funciona sem scripts externos e oferece baixa editável',()=>{
  const html=fs.readFileSync(require.resolve('../Demonstracao-Fechamento-KM.html'),'utf8');
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length>=3);
  for(const [,source] of scripts) new vm.Script(source);
  assert.doesNotMatch(html,/<script\s+src=/i);
  assert.match(html,/connect-src 'none'/);
  assert.match(html,/id="demo-payment-amount"/);
  assert.match(html,/Registrar baixa parcial/);
  assert.match(html,/Quitar saldo/);
});
