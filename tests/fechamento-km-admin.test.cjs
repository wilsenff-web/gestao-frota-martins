const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const km = require('../src/fechamento-km-core.js');

function setup(role='admin') {
  const handlers = {};
  const driver = { id:'driver-1', nome:'Motorista teste', excedente_valor_km:0.5 };
  const vehicles = [{ id:'spin', modelo:'Spin', diaria_trabalho:130 }];
  const trip = { id:'trip-1', motorista_id:driver.id, veiculo_id:'spin', status:'Concluída',
    tipo_uso:'Viagem de trabalho', data:'2026-11-30', data_fim:'2026-11-30', km_inicial:1000, km_final:1600 };
  const state = { db:{motoristas:[driver],veiculos:vehicles,viagens:[trip],pendencias:[],baixas:[]}, saved:0, rendered:'' };
  const context = {
    window:{FrotaFechamentoKm:km}, document:{addEventListener:(name,fn)=>{handlers[name]=fn;}},
    finance:()=>'<div>Financeiro</div>', tab:'Pendências', myProfile:{role}, db:state.db,
    isDriver:()=>role==='driver', agoraLocal:()=>({data:'2026-12-09'}),
    money:n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),
    esc:s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
    date:s=>s||'—', detailCell:(k,v)=>`<div>${k}:${v}</div>`, render:()=>{state.rendered=context.finance();},
    id:()=> 'charge-1', save:async()=>{state.saved++;}, loadOnline:async()=>{},
    crypto:{randomUUID:()=> 'unused'}, console
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(require.resolve('../src/fechamento-km-admin.js'),'utf8'),context);
  return {context,handlers,state};
}

test('admin vê o fechamento e o histórico na aba de pendências',()=>{
  const {context,state}=setup();
  const html=context.finance();
  assert.match(html,/Consulta e fechamento semanal de KM/);
  assert.match(html,/Histórico de fechamentos/);
  assert.match(html,/Motorista teste/);
  state.rendered=html;
});

test('motorista não recebe o painel administrativo de fechamento',()=>{
  const {context}=setup('driver');
  assert.equal(context.finance(),'<div>Financeiro</div>');
});

test('ação do admin cria uma cobrança congelada, uma única vez, em Pendências',async()=>{
  const {context,handlers,state}=setup();
  handlers.change({target:{matches:selector=>selector==='[data-fechamento-data]',value:'2026-11-30'}});
  const button={dataset:{},disabled:false};
  const event={target:{closest:selector=>selector==='[data-fechamento-gerar]'?button:null}};
  await handlers.click(event);
  assert.equal(state.saved,1);
  assert.equal(state.db.pendencias.length,1);
  assert.equal(state.db.pendencias[0].tipo,'Fechamento semanal de KM');
  assert.equal(state.db.pendencias[0].fechamento_km_snapshot.valor_km,0.5);
  assert.equal(state.db.pendencias[0].fechamento_km_snapshot.km_rodados,600);
  assert.match(state.db.pendencias[0].fechamento_km_chave,/^driver-1:2026-11-30$/);
  await handlers.click(event);
  assert.equal(state.saved,1);
  assert.equal(state.db.pendencias.length,1);
});
