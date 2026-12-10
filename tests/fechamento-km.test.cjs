const test = require('node:test');
const assert = require('node:assert/strict');
const km = require('../src/fechamento-km-core.js');

const week = '2026-11-30';
const driver = { id:'driver-1', nome:'Motorista', excedente_valor_km:0.5 };
const vehicles = [
  { id:'spin', modelo:'Spin', diaria_trabalho:130 },
  { id:'zafira', modelo:'Zafira', diaria_trabalho:150 }
];
function trip(id, day, vehicle, initial, final, extra={}) {
  return { id, motorista_id:driver.id, veiculo_id:vehicle, status:'Concluída',
    tipo_uso:'Viagem de trabalho', data:day, data_fim:day,
    km_inicial:initial, km_final:final, ...extra };
}

test('semana começa na segunda e termina no sábado, inclusive em dezembro',()=>{
  assert.equal(km.weekStart('2026-12-06'),'2026-11-30');
  assert.equal(km.addDays('2026-11-30',5),'2026-12-05');
});

test('semana inteira com um veículo conta uma diária por dia e não duplica o odômetro',()=>{
  const trips=[];
  for(let day=0;day<6;day++) trips.push(trip('t'+day,km.addDays(week,day),'spin',day*100,day*100+100));
  const result=km.calculate({trips,driver,vehicles,start:week});
  assert.equal(result.km,600);
  assert.equal(result.dailyTotal,780);
  assert.equal(result.allowance,1560);
  assert.equal(result.excess,0);
  assert.equal(result.total,780);
});

test('dois veículos no mesmo dia aplicam meia diária em cada veículo',()=>{
  const trips=[trip('spin-1',week,'spin',1000,1100),trip('zafira-1',week,'zafira',2000,2100)];
  const result=km.calculate({trips,driver,vehicles,start:week});
  assert.equal(result.dailyTotal,140);
  assert.equal(result.allowance,280);
  assert.equal(result.km,200);
  assert.equal(result.excess,0);
});

test('semana trabalhada em apenas dois dias usa duas diárias na franquia',()=>{
  const trips=[trip('a',week,'spin',0,250),trip('b',km.addDays(week,2),'spin',250,500)];
  const result=km.calculate({trips,driver,vehicles,start:week});
  assert.equal(result.workdays,2);
  assert.equal(result.dailyTotal,260);
  assert.equal(result.allowance,520);
  assert.equal(result.excess,0);
});

test('KM abaixo da franquia não cria excedente',()=>{
  const result=km.calculate({trips:[trip('a',week,'spin',100,300)],driver,vehicles,start:week});
  assert.equal(result.excess,0);
  assert.equal(result.extraTotal,0);
});

test('KM acima da franquia inclui diária e excedente no valor já usado pela prévia',()=>{
  const trips=[];
  for(let day=0;day<6;day++) trips.push(trip('t'+day,km.addDays(week,day),'spin',day*300,day*300+300));
  const result=km.calculate({trips,driver,vehicles,start:week});
  assert.equal(result.km,1800);
  assert.equal(result.allowance,1560);
  assert.equal(result.excess,240);
  assert.equal(result.extraTotal,120);
  assert.equal(result.total,900);
});

test('motorista com meta diária usa a meta e a quantidade de dias trabalhados',()=>{
  const result=km.calculate({trips:[trip('a',week,'spin',0,400),trip('b',km.addDays(week,1),'spin',400,800)],driver:{...driver,meta_diaria_km:350},vehicles,start:week});
  assert.equal(result.allowance,700);
  assert.equal(result.excess,100);
});

test('consulta histórica usa a semana de conclusão e filtra usos que não são trabalho',()=>{
  const trips=[
    trip('closed',week,'spin',0,300,{data:'2026-11-29',data_fim:week}),
    trip('private',week,'spin',300,900,{tipo_uso:'Uso particular do motorista'}),
    trip('open',week,'spin',900,1000,{status:'Em andamento'})
  ];
  const result=km.calculate({trips,driver,vehicles,start:week});
  assert.equal(result.trips.length,1);
  assert.equal(result.km,300);
});

test('viagens repetidas por ID ou leitura idêntica não duplicam KM',()=>{
  const first=trip('a',week,'spin',100,200);
  const duplicateId={...first};
  const duplicateReading=trip('other-id',week,'spin',100,200);
  const result=km.calculate({trips:[first,duplicateId,duplicateReading],driver,vehicles,start:week});
  assert.equal(result.trips.length,1);
  assert.equal(result.km,100);
  assert.equal(result.duplicateCount,2);
});

test('pendência salva a tarifa e os valores do fechamento para não recalcular depois',()=>{
  const result=km.calculate({trips:[trip('a',week,'spin',0,500)],driver,vehicles,start:week});
  const charge=km.createCharge({id:'charge-1',driver,result,createdAt:'2026-12-06T12:00:00.000Z'});
  assert.equal(charge.valor,result.total);
  assert.equal(charge.fechamento_km_snapshot.valor_km,0.5);
  assert.equal(charge.fechamento_km_snapshot.franquia_km,result.allowance);
  assert.equal(km.findCharge([charge],driver.id,week),charge);
  const nextRates=km.calculate({trips:[trip('a',week,'spin',0,500)],driver:{...driver,excedente_valor_km:0.75},vehicles:[{id:'spin',modelo:'Spin',diaria_trabalho:180}],start:week});
  assert.notEqual(nextRates.total,result.total);
  assert.equal(charge.valor,result.total);
  assert.equal(charge.fechamento_km_snapshot.valor_km,0.5);
});

test('pagamentos parciais, integrais e descontos não se confundem',()=>{
  const charge={id:'charge-1',valor:100};
  assert.equal(km.paymentStats(charge,[]).status,'Pendente');
  const partial=km.paymentStats(charge,[{pendencia_id:charge.id,valor:35,data:'2026-12-06'}]);
  assert.deepEqual([partial.paid,partial.balance,partial.status],[35,65,'Pagamento parcial']);
  const paid=km.paymentStats(charge,[{pendencia_id:charge.id,valor:100,data:'2026-12-06'}]);
  assert.deepEqual([paid.paid,paid.balance,paid.status],[100,0,'Quitada']);
  const discounted=km.paymentStats(charge,[{pendencia_id:charge.id,valor:100,tipo_lancamento:'desconto_produtividade'}]);
  assert.deepEqual([discounted.paid,discounted.discount,discounted.balance,discounted.status],[0,100,0,'Quitada com desconto']);
});

test('uma mesma semana/motorista encontra uma única cobrança',()=>{
  const result=km.calculate({trips:[trip('a',week,'spin',0,500)],driver,vehicles,start:week});
  const charge=km.createCharge({id:'charge-1',driver,result,createdAt:'2026-12-06T12:00:00.000Z'});
  assert.equal(km.chargeKey(driver.id,week),'driver-1:2026-11-30');
  assert.equal(km.findCharge([charge],driver.id,'2026-12-02'),charge);
  assert.equal(km.findCharge([charge],driver.id,'2026-12-07'),undefined);
});
