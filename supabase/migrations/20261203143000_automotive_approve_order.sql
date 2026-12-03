create or replace function public.auto_aprovar_e_gerar_ordem(p_orcamento uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  origem public.auto_orcamentos%rowtype;
  ordem public.auto_ordens%rowtype;
begin
  if not martins_private.is_admin() then
    raise exception 'Apenas administradores podem aprovar orçamentos.' using errcode = '42501';
  end if;

  select * into origem from public.auto_orcamentos where id = p_orcamento for update;
  if not found then raise exception 'Orçamento não encontrado.'; end if;

  select * into ordem from public.auto_ordens where orcamento_id = p_orcamento;
  if found then return to_jsonb(ordem); end if;

  if origem.status <> 'aprovado' then
    update public.auto_orcamentos set status = 'aprovado' where id = p_orcamento;
  end if;

  insert into public.auto_ordens(orcamento_id) values (p_orcamento) returning * into ordem;
  return to_jsonb(ordem);
end;
$$;

revoke all on function public.auto_aprovar_e_gerar_ordem(uuid) from public, anon;
grant execute on function public.auto_aprovar_e_gerar_ordem(uuid) to authenticated;
