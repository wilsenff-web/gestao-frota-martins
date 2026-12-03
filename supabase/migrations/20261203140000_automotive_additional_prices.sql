-- Sugestões de mão de obra por serviço. Ponto médio de faixas editoriais em reais.
begin;
lock table public.auto_precos in share row exclusive mode;
with faixas(nome, fonte, minimo, maximo) as (
  values
    ('Substituir amortecedores traseiros em par', 'ag', 260, 260),
    ('Substituir braço axial da direção', 'ag', 120, 120),
    ('Rodiziar conjunto de quatro rodas', 'ag', 70, 70),
    ('Substituir filtro de óleo do motor', 'ag', 45, 45),
    ('Substituir bomba elétrica auxiliar', 'ag', 215, 215),
    ('Substituir carcaça da válvula termostática', 'ag', 145, 145),
    ('Substituir radiador do aquecedor', 'ag', 500, 500),
    ('Substituir boia do tanque', 'ag', 170, 170),
    ('Substituir regulador da pressão de combustível', 'ag', 145, 145),
    ('Substituir sensor de rotação', 'ag', 115, 115),
    ('Substituir sensor de fase', 'ag', 115, 115),
    ('Substituir sensor de temperatura do motor', 'ag', 85, 85),
    ('Substituir lâmpada de farol', 'ag', 45, 45),
    ('Substituir lâmpada de lanterna traseira', 'ag', 45, 45),
    ('Substituir cilindro mestre da embreagem', 'ag', 170, 170),
    ('Substituir cabo do pedal da embreagem', 'ag', 85, 85),
    ('Substituir silencioso traseiro', 'ag', 100, 100),
    ('Substituir silencioso intermediário', 'ag', 115, 115),
    ('Substituir tubo intermediário do escape', 'ag', 115, 115),
    ('Substituir flexível de escapamento', 'ag', 145, 145),
    ('Diagnóstico de consumo elevado de combustível', 'ag', 145, 145),
    ('Substituir fechadura da porta', 'ag', 170, 170),
    ('Balancear roda de liga por unidade', 't', 15, 35),
    ('Balancear roda de aço por unidade', 't', 15, 35),
    ('Reparar furo elegível pelo lado interno', 't', 25, 80)
), fontes(codigo, descricao, url, regiao) as (
  values
    ('ag', 'Agury Auto Center · Mão de obra por serviço', 'https://aguryautocenter.com/servicos', 'São Paulo/SP'),
    ('t', 'TorqueApp · Guia de borracharia', 'https://torqueapp.com.br/guias/borracharia/como-precificar', 'Brasil')
), inseridas as (
  insert into public.auto_referencias
    (servico_id, natureza, fonte, url, regiao, data_referencia, preco_centavos, observacoes)
  select s.id, 'referencia_publica', f.descricao, f.url, f.regiao, date '2026-12-03',
    (p.minimo + p.maximo) * 50,
    case when p.minimo = p.maximo then 'Valor médio de mão de obra publicado pela oficina. Peças à parte.'
      else format('Ponto médio da faixa de serviço de R$ %s a R$ %s. Confira o escopo do reparo.', p.minimo, p.maximo) end
  from faixas p join fontes f on f.codigo=p.fonte
  join public.auto_servicos s on s.nome=p.nome
  where not exists (select 1 from public.auto_precos a where a.servico_id=s.id and a.complexidade='padrao')
  returning id, servico_id
)
insert into public.auto_precos (servico_id, complexidade, referencia_id, referencia_original_id)
select servico_id, 'padrao', id, id from inseridas;
commit;
