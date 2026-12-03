-- Additive migration. Apply first to a separate environment.
begin;

create table public.auto_clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 160),
  documento text, telefone text, endereco text, cidade text,
  uf text check (uf is null or uf ~ '^[A-Z]{2}$'),
  observacoes text,
  created_at timestamptz not null default now()
);

create table public.auto_veiculos (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.auto_clientes(id),
  modelo text not null check (length(btrim(modelo)) between 1 and 160),
  placa text,
  ano integer check (ano between 1886 and 2200),
  cor text, chassi text,
  km integer check (km >= 0),
  observacoes text,
  unique (cliente_id, id)
);

create table public.auto_config (
  id boolean primary key default true check (id),
  empresa text not null default 'Gestão de Frota Martins',
  documento text, contato text, endereco text, logotipo text,
  validade_dias integer not null default 7 check (validade_dias between 1 and 365)
);
insert into public.auto_config default values;

create table public.auto_servicos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 180),
  categoria text not null,
  ativo boolean not null default true,
  favorito boolean not null default false,
  unique (categoria, nome)
);

create table public.auto_referencias (
  id uuid primary key default gen_random_uuid(),
  servico_id uuid not null references public.auto_servicos(id),
  natureza text not null check (natureza in ('cotacao_local','referencia_publica','ajuste_administrativo')),
  fonte text not null check (length(btrim(fonte)) > 0),
  url text,
  regiao text not null,
  data_referencia date not null,
  preco_centavos integer not null check (preco_centavos >= 0),
  observacoes text,
  created_at timestamptz not null default now(),
  unique (servico_id, id)
);

create table public.auto_precos (
  servico_id uuid not null references public.auto_servicos(id),
  complexidade text not null check (complexidade in ('padrao','intermediaria','alta')),
  referencia_id uuid not null,
  referencia_original_id uuid not null,
  primary key (servico_id, complexidade),
  foreign key (servico_id, referencia_id) references public.auto_referencias(servico_id, id),
  foreign key (servico_id, referencia_original_id) references public.auto_referencias(servico_id, id)
);

create table public.auto_orcamentos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  cliente_id uuid not null references public.auto_clientes(id),
  veiculo_cliente_id uuid,
  veiculo_frota_id text,
  cliente_snapshot jsonb not null check (jsonb_typeof(cliente_snapshot) = 'object'),
  veiculo_snapshot jsonb not null check (jsonb_typeof(veiculo_snapshot) = 'object'),
  itens jsonb not null check (jsonb_typeof(itens) = 'array'),
  desconto_tipo text not null default 'centavos' check (desconto_tipo in ('centavos','percentual')),
  desconto_valor numeric(12,2) not null default 0 check (desconto_valor >= 0),
  subtotal_centavos bigint not null,
  desconto_centavos bigint not null,
  total_centavos bigint not null,
  observacoes text,
  emissao date not null default (now() at time zone 'America/Sao_Paulo')::date,
  validade_dias integer not null default 7 check (validade_dias between 1 and 365),
  status text not null default 'rascunho' check (status in ('rascunho','aguardando_aprovacao','aprovado','cancelado')),
  created_at timestamptz not null default now(),
  foreign key (cliente_id, veiculo_cliente_id) references public.auto_veiculos(cliente_id, id),
  check (num_nonnulls(veiculo_frota_id, veiculo_cliente_id) = 1)
);

create table public.auto_ordens (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  orcamento_id uuid not null unique references public.auto_orcamentos(id),
  snapshot jsonb not null,
  status text not null default 'aprovado' check (status in ('rascunho','aguardando_aprovacao','aprovado','em_execucao','concluido','cancelado')),
  observacoes text,
  conclusao_em timestamptz,
  created_at timestamptz not null default now()
);

create table public.auto_historico (
  id bigint generated always as identity primary key,
  orcamento_id uuid references public.auto_orcamentos(id),
  ordem_id uuid references public.auto_ordens(id),
  anterior text,
  status text not null,
  observacoes text,
  criado_por uuid not null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(orcamento_id, ordem_id) = 1)
);

do $$
declare t text;
begin
  foreach t in array array['auto_clientes','auto_veiculos','auto_config','auto_servicos',
      'auto_referencias','auto_precos','auto_orcamentos','auto_ordens','auto_historico']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy admin_select on public.%I for select to authenticated using ((select martins_private.is_admin()))',t);
    if t <> 'auto_historico' then
      execute format('grant insert, update on public.%I to authenticated',t);
      execute format('create policy admin_write on public.%I for all to authenticated using ((select martins_private.is_admin())) with check ((select martins_private.is_admin()))',t);
    end if;
  end loop;
end
$$;

revoke update on public.auto_referencias from authenticated;
grant delete on public.auto_servicos to authenticated;

create function martins_private.auto_calcular_orcamento()
returns trigger language plpgsql set search_path = '' as $$
declare
  item jsonb;
  subtotal bigint := 0;
  desconto bigint;
begin
  if tg_op = 'UPDATE' then
    if old.status in ('aprovado','cancelado') and
       (to_jsonb(old) - 'status') is distinct from (to_jsonb(new) - 'status') then
      raise exception 'Duplique o orçamento para alterar valores ou dados já aprovados.';
    end if;
    if new.status <> old.status and not (
      (old.status = 'rascunho' and new.status in ('aguardando_aprovacao','aprovado','cancelado'))
      or (old.status = 'aguardando_aprovacao' and new.status in ('aprovado','cancelado'))
      or (old.status = 'aprovado' and new.status = 'cancelado')
    ) then raise exception 'Alteração de status inválida.'; end if;
    if new.status = 'cancelado' and exists (
      select 1 from public.auto_ordens where orcamento_id = new.id and status <> 'cancelado'
    ) then
      raise exception 'Cancele a ordem de serviço vinculada primeiro.';
    end if;
  end if;
  if jsonb_typeof(new.itens) is distinct from 'array' or jsonb_array_length(new.itens) not between 1 and 250 then
    raise exception 'Adicione de 1 a 250 itens.';
  end if;
  for item in select value from jsonb_array_elements(new.itens)
  loop
    if coalesce(item->>'tipo','') not in ('mao_de_obra','peca','outro')
       or length(btrim(coalesce(item->>'descricao',''))) not between 1 and 220
       or coalesce(item->>'quantidade','') !~ '^[1-9][0-9]{0,3}$'
       or coalesce(item->>'unitario_centavos','') !~ '^[0-9]{1,9}$' then
      raise exception 'Confira descrição, quantidade e valor unitário dos itens.';
    end if;
    subtotal := subtotal + (item->>'quantidade')::bigint * (item->>'unitario_centavos')::bigint;
  end loop;
  if new.desconto_tipo = 'percentual' then
    if new.desconto_valor > 100 then raise exception 'O desconto percentual pode ser de até 100%%.'; end if;
    desconto := round(subtotal * new.desconto_valor / 100);
  else
    desconto := round(new.desconto_valor);
  end if;
  if desconto > subtotal then raise exception 'O desconto excede o subtotal.'; end if;
  if new.veiculo_frota_id is not null and
     (tg_op = 'INSERT' or new.veiculo_frota_id is distinct from old.veiculo_frota_id) and not exists (
       select 1 from public.frota_records where kind = 'veiculos' and id = new.veiculo_frota_id
     ) then
    raise exception 'Veículo da frota não encontrado.';
  end if;
  new.subtotal_centavos := subtotal;
  new.desconto_centavos := desconto;
  new.total_centavos := subtotal - desconto;
  return new;
end
$$;

create trigger auto_calcular before insert or update on public.auto_orcamentos
for each row execute function martins_private.auto_calcular_orcamento();

create function martins_private.auto_ordem_proteger()
returns trigger language plpgsql set search_path = '' as $$
declare
  origem public.auto_orcamentos%rowtype;
begin
  if tg_op = 'INSERT' then
    select * into origem from public.auto_orcamentos where id = new.orcamento_id for update;
    if not found or origem.status <> 'aprovado' then raise exception 'Aprove o orçamento primeiro.'; end if;
    new.snapshot := to_jsonb(origem);
    new.status := 'aprovado';
    new.conclusao_em := null;
  else
    if new.orcamento_id is distinct from old.orcamento_id or new.snapshot is distinct from old.snapshot then
      raise exception 'A ordem deve preservar o orçamento aprovado.';
    end if;
    if new.status <> old.status and not (
      (old.status = 'aprovado' and new.status in ('em_execucao','cancelado'))
      or (old.status = 'em_execucao' and new.status in ('concluido','cancelado'))
      or (old.status = 'rascunho' and new.status in ('aguardando_aprovacao','cancelado'))
      or (old.status = 'aguardando_aprovacao' and new.status in ('aprovado','cancelado'))
    ) then raise exception 'Alteração de status inválida.'; end if;
    new.conclusao_em := case when new.status = 'concluido' then coalesce(old.conclusao_em, now()) end;
  end if;
  return new;
end
$$;

create trigger auto_ordem_validar before insert or update on public.auto_ordens
for each row execute function martins_private.auto_ordem_proteger();

create function martins_private.auto_registrar_historico()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  anterior text;
begin
  if auth.uid() is null or not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if to_jsonb(new) = to_jsonb(old) then return new; end if;
    anterior := old.status;
  end if;
  insert into public.auto_historico (orcamento_id, ordem_id, anterior, status, observacoes, criado_por)
  values (case when tg_table_name = 'auto_orcamentos' then new.id end,
          case when tg_table_name = 'auto_ordens' then new.id end,
          anterior, new.status, new.observacoes, auth.uid());
  return new;
end
$$;

revoke all on function martins_private.auto_calcular_orcamento(),
  martins_private.auto_ordem_proteger(), martins_private.auto_registrar_historico() from public, anon, authenticated;

create trigger auto_orcamento_historico after insert or update on public.auto_orcamentos
for each row execute function martins_private.auto_registrar_historico();

create trigger auto_ordem_historico after insert or update on public.auto_ordens
for each row execute function martins_private.auto_registrar_historico();

create function public.auto_salvar_preco(p_referencia jsonb, p_complexidade text)
returns uuid language plpgsql set search_path = '' as $$
declare
  nova public.auto_referencias%rowtype;
begin
  if not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  nova := jsonb_populate_record(null::public.auto_referencias, p_referencia);
  insert into public.auto_referencias (servico_id, natureza, fonte, url, regiao, data_referencia,
      preco_centavos, observacoes)
  values (nova.servico_id, nova.natureza, nova.fonte, nova.url, nova.regiao, nova.data_referencia,
      nova.preco_centavos, nova.observacoes)
  returning * into nova;
  insert into public.auto_precos (servico_id, complexidade, referencia_id, referencia_original_id)
  values (nova.servico_id, p_complexidade, nova.id, nova.id)
  on conflict (servico_id, complexidade) do update set referencia_id = excluded.referencia_id;
  return nova.id;
end
$$;

create table public.auto_manutencoes (
  ordem_id uuid primary key references public.auto_ordens(id),
  manutencao_id text not null unique,
  criado_em timestamptz not null default now()
);
alter table public.auto_manutencoes enable row level security;
revoke all on public.auto_manutencoes from public, anon, authenticated;
grant select, insert on public.auto_manutencoes to authenticated;
create policy admin_manutencoes on public.auto_manutencoes to authenticated
  using ((select martins_private.is_admin())) with check ((select martins_private.is_admin()));

create function public.auto_registrar_manutencao(p_ordem uuid, p_km integer, p_data date)
returns text language plpgsql set search_path = '' as $$
declare
  ordem public.auto_ordens%rowtype;
  servicos jsonb;
  descricao text;
  item jsonb;
  carro text;
  registro text := p_ordem::text;
  total numeric;
  saldo bigint;
  restante bigint;
  bruto bigint;
  custo bigint;
  car_data jsonb;
  agora timestamptz := now();
  dados jsonb;
begin
  if not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  select * into ordem from public.auto_ordens where id = p_ordem for update;
  if not found or ordem.status <> 'concluido' then raise exception 'Conclua a ordem antes de registrar a manutenção.'; end if;
  if exists (select 1 from public.auto_manutencoes where ordem_id = p_ordem) then
    raise exception 'Esta ordem já foi registrada na manutenção.' using errcode = '23505';
  end if;
  carro := ordem.snapshot->>'veiculo_frota_id';
  if carro is null then raise exception 'A ordem não pertence a um veículo da frota.'; end if;
  select data into car_data from public.frota_records where kind = 'veiculos' and id = carro for update;
  if not found then raise exception 'Veículo da frota não encontrado.'; end if;
  if p_km is null or p_km < 0 or p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Informe a quilometragem e a data do serviço.';
  end if;
  saldo := (ordem.snapshot->>'total_centavos')::bigint;
  restante := (ordem.snapshot->>'subtotal_centavos')::bigint;
  total := saldo / 100.0;
  servicos := '[]'::jsonb;
  for item in select value from jsonb_array_elements(ordem.snapshot->'itens') loop
    bruto := (item->>'quantidade')::bigint * (item->>'unitario_centavos')::bigint;
    custo := case when restante > 0 then round(bruto::numeric * saldo / restante) else 0 end;
    restante := restante - bruto;
    saldo := saldo - custo;
    servicos := servicos || jsonb_build_array(jsonb_build_object('descricao', item->>'descricao',
      'valor', custo / 100.0, 'plano_id', '',
      'tipo_custo', case when item->>'tipo' = 'mao_de_obra' then 'mao_de_obra' else 'outros' end,
      'origem_mao_obra', 'nao_informado'));
  end loop;
  descricao := 'Ordem de serviço nº ' || ordem.numero;
  dados := jsonb_build_object('veiculo_id', carro, 'data', p_data, 'valor', total,
    'criado_em', agora, 'alterado_em', agora);
  insert into public.auto_manutencoes (ordem_id, manutencao_id) values (p_ordem, registro);
  insert into public.frota_records (kind,id,data,version) values
    ('manutencoes',registro,dados || jsonb_build_object('id',registro,'km',p_km,'servico',descricao,
      'servicos',servicos,'observacoes',coalesce(ordem.observacoes, ordem.snapshot->>'observacoes','')),1),
    ('despesas','manutencao-' || registro,dados || jsonb_build_object('id','manutencao-' || registro,
      'manutencao_id',registro,'descricao','Manutenção: ' || descricao),1);
  if coalesce(nullif(car_data->>'km','')::numeric,0) < p_km then
    update public.frota_records set data = data || jsonb_build_object('km',p_km,'alterado_em',agora),
      version = version + 1, updated_at = agora where kind = 'veiculos' and id = carro;
  end if;
  return registro;
end
$$;

create function public.auto_reajustar_precos(p_acao text, p_categoria text default null, p_percentual numeric default null)
returns integer language plpgsql set search_path = '' as $$
declare
  item record;
  nova uuid;
  alterados integer := 0;
begin
  if not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  if p_acao not in ('percentual','originais') or
     (p_acao = 'percentual' and (p_percentual is null or p_percentual not between -100 and 1000)) then
    raise exception 'Reajuste inválido.';
  end if;
  for item in
    select p.*, r.preco_centavos, r.regiao
    from public.auto_precos p join public.auto_servicos s on p.servico_id = s.id
    join public.auto_referencias r on p.referencia_id = r.id
    where (p_categoria is null or s.categoria = p_categoria)
    order by p.servico_id, p.complexidade
    for update of p
  loop
    if p_acao = 'originais' then
      update public.auto_precos set referencia_id = referencia_original_id
      where servico_id = item.servico_id and complexidade = item.complexidade;
    else
      insert into public.auto_referencias (servico_id,natureza,fonte,regiao,data_referencia,
        preco_centavos,observacoes)
      values (item.servico_id,'ajuste_administrativo','Reajuste percentual da administração',
        item.regiao,(now() at time zone 'America/Sao_Paulo')::date,
        round(item.preco_centavos * (1 + p_percentual / 100)),
        'Referência anterior: ' || item.referencia_id::text) returning id into nova;
      update public.auto_precos set referencia_id = nova
      where servico_id = item.servico_id and complexidade = item.complexidade;
    end if;
    alterados := alterados + 1;
  end loop;
  return alterados;
end
$$;

revoke all on function public.auto_salvar_preco(jsonb,text), public.auto_registrar_manutencao(uuid,integer,date),
  public.auto_reajustar_precos(text,text,numeric)
  from public, anon, authenticated;
grant execute on function public.auto_salvar_preco(jsonb,text), public.auto_registrar_manutencao(uuid,integer,date),
  public.auto_reajustar_precos(text,text,numeric) to authenticated;

commit;
