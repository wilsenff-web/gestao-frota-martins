import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { centavos, mensagem, totais, whatsapp } from '../../docs/automotivo/calculos.mjs';
import { gerarPdf } from '../../docs/automotivo/pdf.mjs';

const require = createRequire(import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const pdfLib = require('pdf-lib');
const db = new PGlite();
const uid = '00000000-0000-4000-8000-000000000001';
const motor = '00000000-0000-4000-8000-000000000002';
await db.exec(`
  create role anon;
  create role authenticated;
  create schema auth;
  create schema martins_private;
  grant usage on schema auth,martins_private to authenticated;
  create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.test_uid',true),'')::uuid$$;
  create function martins_private.is_admin() returns boolean language sql stable as
    $$select auth.uid() = '${uid}'::uuid$$;
  create table public.frota_records(kind text,id text,data jsonb,version integer,
    updated_at timestamptz default now(),primary key(kind,id));
  alter table public.frota_records enable row level security;
  grant select,insert,update on public.frota_records to authenticated;
  create policy fixture_frota on public.frota_records to authenticated
    using (martins_private.is_admin()) with check (martins_private.is_admin());
  insert into public.frota_records (kind,id,data,version) values ('veiculos','frota-teste','{"km":1000}',1);
`);
for (const id of ['20261203133000_automotive_estimates','20261203134000_automotive_catalog','20261203135000_automotive_price_references','20261203140000_automotive_additional_prices','20261203141000_automotive_alternator_belt','20261203142000_automotive_pix','20261203143000_automotive_approve_order','20261203144000_automotive_maintenance_plans']) {
  await db.exec(await readFile(new URL('../../supabase/migrations/' + id + '.sql',import.meta.url),'utf8'));
}
const first = async (sql,args) => (await db.query(sql,args)).rows[0];
await db.exec(`set role authenticated; set request.test_uid='${motor}'`);
assert.equal((await first('select count(*)::int n from auto_servicos')).n,0);
await assert.rejects(db.exec("insert into auto_clientes(nome) values ('Negado')"),/row-level security/);
await assert.rejects(db.exec("select auto_reajustar_precos('originais')"),/exclusivo/);
await db.exec('set role anon');
await assert.rejects(db.exec('select * from auto_servicos'),/permission denied/);
await db.exec(`set role authenticated; set request.test_uid='${uid}'`);
assert.equal((await first('select count(*)::int n from auto_servicos')).n,511);
assert.equal((await first('select count(*)::int n from auto_precos')).n,82);
const c = await first("insert into auto_clientes(nome,telefone) values ('Cliente teste','(22) 99999-1234') returning *");
const v = await first("insert into auto_veiculos(cliente_id,modelo,placa,km) values ($1,'Veículo de terceiro','AAA1A11',345) returning *",[c.id]);
const itens = [{tipo:'mao_de_obra',descricao:'Regulagem de porta',quantidade:1,unitario_centavos:5000},
  {tipo:'peca',descricao:'Parafuso',quantidade:2,unitario_centavos:500}];
assert.equal(centavos('50,90'),5090);
assert.deepEqual(totais(itens,'percentual',1000),{subtotal:6000,desconto:600,total:5400});
const criar = (id, frota, valor = 10) => first(`
  insert into auto_orcamentos(cliente_id,veiculo_cliente_id,veiculo_frota_id,cliente_snapshot,veiculo_snapshot,itens,desconto_tipo,desconto_valor)
  values($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,'percentual',$7) returning *
`,[c.id,id,frota,JSON.stringify(c),JSON.stringify(v),JSON.stringify(itens),valor]);
const cotacao = await criar(v.id,null);
assert.equal(Number(cotacao.total_centavos),5400);
await assert.rejects(criar(v.id,null,120),/até 100/);
await assert.rejects(first('insert into auto_ordens(orcamento_id) values ($1) returning *',[cotacao.id]),/Aprove/);
const aprovada = await first('select auto_aprovar_e_gerar_ordem($1) as ordem',[cotacao.id]);
const repetida = await first('select auto_aprovar_e_gerar_ordem($1) as ordem',[cotacao.id]);
assert.equal(aprovada.ordem.id,repetida.ordem.id);
await assert.rejects(first("update auto_orcamentos set desconto_valor=0 where id=$1",[cotacao.id]),/Duplique/);
const os = aprovada.ordem;
assert.equal(Number(os.snapshot.total_centavos),5400);
await assert.rejects(first("insert into auto_ordens(orcamento_id) values ($1)",[cotacao.id]),/duplicate key/);
await assert.rejects(first("update auto_ordens set status='concluido' where id=$1",[os.id]),/inválida/);
for (const status of ['em_execucao','concluido']) await first('update auto_ordens set status=$1 where id=$2',[status,os.id]);
await assert.rejects(first("select auto_registrar_manutencao($1,1200,date '2026-12-01')",[os.id]),/não pertence/);
const frota = await criar(null,'frota-teste');
assert.notEqual(frota.numero,cotacao.numero);
await first("update auto_orcamentos set status='aprovado' where id=$1",[frota.id]);
const ordem = await first("insert into auto_ordens(orcamento_id) values ($1) returning *",[frota.id]);
await assert.rejects(first("select auto_registrar_manutencao($1,1200,date '2026-12-01')",[ordem.id]),/Conclua/);
for (const status of ['em_execucao','concluido']) await first('update auto_ordens set status=$1 where id=$2',[status,ordem.id]);
await db.exec(`insert into frota_records(kind,id,data,version) values
  ('viagens','viagem-km','{"veiculo_id":"frota-teste","status":"Concluída","km_final":"1150"}',1),
  ('planos_manutencao','oleo-teste','{"veiculo_id":"frota-teste","servico":"Troca de óleo","intervalo_km":10000,"intervalo_dias":180}',1),
  ('planos_manutencao','outro-carro','{"veiculo_id":"outro","servico":"Troca de óleo"}',1);`);
const contexto = await first("select auto_contexto_manutencao('frota-teste') as contexto");
assert.deepEqual(contexto.contexto,{km:1150,planos:[{id:'oleo-teste',servico:'Troca de óleo'}]});
const registrar = vinculos => first("select auto_registrar_manutencao_com_planos($1,1200,date '2026-12-01',$2::jsonb) as id",[ordem.id,JSON.stringify(vinculos)]);
await assert.rejects(registrar({'0':'outro-carro'}),/pertencer ao veículo/);
assert.equal((await first("select count(*)::int n from auto_manutencoes")).n,0);
const lancamento = await registrar({'0':'oleo-teste'});
await assert.rejects(registrar({'0':'oleo-teste'}),/já foi/);
const proximo = await first(`select data->'servicos'->0->>'plano_id' plano,
  (data->>'km')::int + 10000 km, ((data->>'data')::date + 180)::text prazo
  from frota_records where kind='manutencoes' and id=$1`,[lancamento.id]);
assert.deepEqual(proximo,{plano:'oleo-teste',km:11200,prazo:'2027-05-30'});
assert.equal((await first("select count(*)::int n from frota_records where kind='despesas'")).n,1);
await assert.rejects(first("select auto_registrar_manutencao($1,1200,date '2026-12-01')",[ordem.id]),/já foi/);
assert.equal((await first("select data->>'valor' as valor from frota_records where kind='despesas'")).valor,'54.0000000000000000');
assert.equal((await first("select data->>'km' km from frota_records where kind='veiculos'")).km,'1200');
assert.equal((await first('select count(*)::int n from auto_historico')).n,10);
const servico = await first("select * from auto_servicos where nome='Substituir óleo e filtro do motor'");
const ref = {servico_id:servico.id,natureza:'ajuste_administrativo',fonte:'Teste isolado',regiao:'Local de teste',
  data_referencia:'2026-12-03',preco_centavos:6500};
await first("select auto_salvar_preco($1::jsonb,'padrao')",[JSON.stringify(ref)]);
assert.equal((await first("select auto_reajustar_precos('percentual','Óleos e filtros',10) n")).n,5);
assert.equal((await first("select auto_reajustar_precos('originais') n")).n,82);
assert.equal(Number((await first('select total_centavos from auto_orcamentos where id=$1',[cotacao.id])).total_centavos),5400);
const doc = {...cotacao,numero:1,emissao:'2026-12-03'};
const msg = mensagem(doc,'ORÇAMENTO',{
  empresa:'Oficina de teste',contato:'Chave Pix exemplo',endereco:'Silva Jardim - RJ'
});
assert.match(msg,/🏢 \*EMITENTE\*\nOficina de teste\nSilva Jardim - RJ\nChave Pix: exemplo/);
assert.doesNotMatch(mensagem(doc),/EMITENTE/);
assert.match(mensagem(doc,'ORÇAMENTO',{contato:'Telefone da oficina',pix:'teste@example.invalid'}),
  /Telefone da oficina\nChave Pix: teste@example.invalid/);
assert.equal(new URL(whatsapp(msg,c.telefone)).searchParams.get('text'),msg);
assert.match(msg,/📋 \*ORÇAMENTO Nº 0001\*/);
assert.match(msg,/🛠️ \*SERVIÇOS\*/);
assert.equal(new URL(whatsapp(msg,c.telefone)).pathname,'/5522999991234');
assert.equal(whatsapp('',c.telefone),'https://wa.me/5522999991234');
for (const ordem of [false,true]) {
  const dados = await gerarPdf(doc,{empresa:'Gestão de Frota Martins'},ordem,pdfLib);
  const pdf = await pdfLib.PDFDocument.load(dados);
  assert.equal(pdf.getPageCount(),1);
  assert.match(pdf.getTitle(),ordem ? /Ordem de serviço/ : /Orçamento/);
}
await db.close();
console.log('Migrações, catálogo, cálculos, RLS, ordem, manutenção, WhatsApp e PDFs validados no ambiente isolado.');
