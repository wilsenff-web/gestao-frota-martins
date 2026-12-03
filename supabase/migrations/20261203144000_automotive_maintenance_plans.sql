create or replace function public.auto_contexto_manutencao(p_veiculo text)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  km_atual numeric;
  planos jsonb;
begin
  if not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.frota_records where kind = 'veiculos' and id = p_veiculo) then
    raise exception 'Veículo da frota não encontrado.';
  end if;

  select max(case when valor ~ '^[0-9]+([.][0-9]+)?$' then valor::numeric end)
  into km_atual
  from (
    select case when kind = 'viagens' then data->>'km_final' else data->>'km' end as valor
    from public.frota_records
    where (kind = 'veiculos' and id = p_veiculo)
       or (data->>'veiculo_id' = p_veiculo and
           (kind = 'manutencoes' or (kind = 'viagens' and data->>'status' = 'Concluída')))
  ) valores;

  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'servico', data->>'servico')
    order by data->>'servico', id), '[]'::jsonb)
  into planos
  from public.frota_records
  where kind = 'planos_manutencao' and data->>'veiculo_id' = p_veiculo;

  return jsonb_build_object('km', km_atual, 'planos', planos);
end;
$$;

create or replace function public.auto_registrar_manutencao_com_planos(
  p_ordem uuid, p_km integer, p_data date, p_vinculos jsonb
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  origem public.auto_ordens%rowtype;
  registro text;
  vinculo record;
  indice integer;
  servicos jsonb;
begin
  if not martins_private.is_admin() then
    raise exception 'Acesso exclusivo da administração.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_vinculos) is distinct from 'object' then
    raise exception 'Revise os planos de manutenção selecionados.';
  end if;
  select * into origem from public.auto_ordens where id = p_ordem for update;
  if not found then raise exception 'Ordem de serviço não encontrada.'; end if;

  for vinculo in select key, value from jsonb_each_text(p_vinculos) loop
    if vinculo.key !~ '^(0|[1-9][0-9]{0,8})$' then
      raise exception 'Item de serviço inválido.';
    end if;
    indice := vinculo.key::integer;
    if (origem.snapshot->'itens'->indice->>'tipo') is distinct from 'mao_de_obra' then
      raise exception 'Vincule planos apenas aos serviços de mão de obra.';
    end if;
    perform 1 from public.frota_records
      where kind = 'planos_manutencao' and id = vinculo.value
        and data->>'veiculo_id' = origem.snapshot->>'veiculo_frota_id'
      for share;
    if not found then raise exception 'O plano precisa pertencer ao veículo da ordem.'; end if;
  end loop;

  registro := public.auto_registrar_manutencao(p_ordem, p_km, p_data);
  if p_vinculos <> '{}'::jsonb then
    select jsonb_agg(
      case when p_vinculos ? (posicao - 1)::text
        then jsonb_set(item, '{plano_id}', p_vinculos->((posicao - 1)::text))
        else item end order by posicao
    ) into servicos
    from public.frota_records r
    cross join lateral jsonb_array_elements(r.data->'servicos') with ordinality as itens(item,posicao)
    where r.kind = 'manutencoes' and r.id = registro;

    update public.frota_records
    set data = jsonb_set(data, '{servicos}', servicos),
      version = version + 1, updated_at = now()
    where kind = 'manutencoes' and id = registro;
    if not found then raise exception 'Não foi possível vincular os planos à manutenção.'; end if;
  end if;
  return registro;
end;
$$;

revoke all on function public.auto_contexto_manutencao(text) from public, anon;
revoke all on function public.auto_registrar_manutencao_com_planos(uuid,integer,date,jsonb) from public, anon;
grant execute on function public.auto_contexto_manutencao(text) to authenticated;
grant execute on function public.auto_registrar_manutencao_com_planos(uuid,integer,date,jsonb) to authenticated;
