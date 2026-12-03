-- Sugestões de mão de obra por serviço. Ponto médio de faixas editoriais em reais.
begin;
lock table public.auto_precos in share row exclusive mode;
with faixas(nome, fonte, minimo, maximo) as (
  values
    ('Substituir óleo e filtro do motor', 'm', 50, 90),
    ('Substituir filtros de ar, cabine e combustível', 'm', 40, 80),
    ('Substituir pastilhas dianteiras por eixo', 'm', 80, 150),
    ('Substituir discos e pastilhas dianteiros', 'm', 130, 220),
    ('Substituir velas e cabos de ignição', 'm', 80, 150),
    ('Alinhar e balancear conjunto de rodas', 'm', 100, 180),
    ('Substituir amortecedores dianteiros em par', 'm', 180, 320),
    ('Substituir bomba d’água', 'm', 220, 420),
    ('Higienizar e recarregar ar-condicionado', 'm', 150, 300),
    ('Substituir correia dentada e tensor', 'm', 280, 520),
    ('Revisão preventiva geral', 'm', 250, 500),
    ('Substituir kit de embreagem', 'm', 450, 900),
    ('Substituir corrente de comando', 'g', 600, 1080),
    ('Substituir junta do cabeçote', 'g', 800, 1440),
    ('Substituir bobina de ignição', 'g', 50, 90),
    ('Substituir radiador', 'g', 200, 360),
    ('Limpar bicos injetores em bancada', 'g', 150, 270),
    ('Limpar corpo de borboleta', 'g', 80, 140),
    ('Substituir bomba de combustível do tanque', 'g', 150, 270),
    ('Substituir filtro de combustível externo', 'g', 40, 80),
    ('Substituir óleo do câmbio manual', 'g', 70, 120),
    ('Substituir junta homocinética externa', 'g', 150, 270),
    ('Substituir coifa da junta homocinética', 'g', 130, 230),
    ('Substituir fluido de freio', 'g', 80, 140),
    ('Substituir cilindro mestre de freio', 'g', 150, 270),
    ('Substituir bandeja de suspensão por lado', 'g', 130, 230),
    ('Substituir pivô de suspensão por lado', 'g', 100, 180),
    ('Substituir bieleta estabilizadora', 'g', 50, 90),
    ('Substituir rolamento da roda dianteira', 'g', 150, 270),
    ('Substituir rolamento da roda traseira', 'g', 150, 270),
    ('Substituir terminal de direção', 'g', 70, 120),
    ('Substituir caixa de direção', 'g', 300, 540),
    ('Substituir bateria de partida', 'g', 30, 60),
    ('Substituir alternador', 'g', 130, 230),
    ('Substituir motor de arranque', 'g', 130, 230),
    ('Leitura de falhas com scanner', 'g', 80, 180),
    ('Higienizar caixa de ventilação', 'g', 80, 150),
    ('Pintar capô', 'g', 450, 900),
    ('Pintar porta', 'g', 400, 800),
    ('Pintar para-choque dianteiro', 'g', 350, 700),
    ('Pintar para-choque traseiro', 'g', 350, 700),
    ('Pintar para-lama', 'g', 400, 800),
    ('Substituir para-choque dianteiro', 'g', 100, 220),
    ('Substituir para-choque traseiro', 'g', 100, 220),
    ('Substituir para-lama parafusado', 'g', 180, 360),
    ('Substituir para-brisa', 'g', 150, 300),
    ('Testar estanqueidade com nitrogênio', 'a', 100, 220),
    ('Substituir filtro secador', 'a', 150, 300),
    ('Substituir ventilador interno', 'a', 140, 300),
    ('Substituir eletroventilador do radiador', 'a', 140, 280),
    ('Substituir condensador', 'a', 200, 400),
    ('Substituir válvula de expansão', 'a', 250, 480),
    ('Substituir compressor', 'a', 380, 700),
    ('Substituir evaporador', 'a', 800, 1600),
    ('Substituir máquina de vidro elétrica', 'e', 130, 260),
    ('Instalar central multimídia', 'e', 120, 280),
    ('Instalar alarme automotivo', 'e', 150, 300)
), fontes(codigo, descricao, url) as (
  values
    ('m', 'Mestre Oficina · Mecânica geral', 'https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-mecanica'),
    ('g', 'Mestre Oficina · Mão de obra por serviço', 'https://mestreoficina.com.br/ferramentas/mao-de-obra'),
    ('a', 'Mestre Oficina · Ar-condicionado', 'https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-ar-condicionado-automotivo'),
    ('e', 'Mestre Oficina · Auto elétrica', 'https://mestreoficina.com.br/ferramentas/tabela-mao-de-obra-auto-eletrica')
), inseridas as (
  insert into public.auto_referencias
    (servico_id, natureza, fonte, url, regiao, data_referencia, preco_centavos, observacoes)
  select s.id, 'referencia_publica', f.descricao, f.url, 'Brasil', date '2026-12-03',
    (p.minimo + p.maximo) * 50,
    format('Sugestão pelo ponto médio da faixa editorial de R$ %s a R$ %s. Mão de obra. Consulte o escopo e a complexidade do veículo.', p.minimo, p.maximo)
  from faixas p join fontes f on f.codigo=p.fonte
  join public.auto_servicos s on s.nome=p.nome
  where not exists (select 1 from public.auto_precos a where a.servico_id=s.id and a.complexidade='padrao')
  returning id, servico_id
)
insert into public.auto_precos (servico_id, complexidade, referencia_id, referencia_original_id)
select servico_id, 'padrao', id, id from inseridas;
commit;
