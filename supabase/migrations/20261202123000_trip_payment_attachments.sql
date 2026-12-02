-- Validate additional payment attachments while retaining legacy originals and receipts.
create function martins_private.validate_payment_attachments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous jsonb := '{}'::jsonb;
  files jsonb := coalesce(new.data->'comprovantes', '[]'::jsonb);
  old_files jsonb;
  file jsonb;
  position integer;
  attachment_path text;
  digest text;
  other_count bigint;
begin
  if tg_op = 'UPDATE' then previous := old.data; end if;
  old_files := coalesce(previous->'comprovantes', '[]'::jsonb);
  if jsonb_typeof(files) <> 'array' or jsonb_array_length(files) > 5 then
    raise exception 'Use uma lista de até cinco comprovantes.';
  end if;
  if length(coalesce(new.data->>'pagador', '')) > 120 then
    raise exception 'O nome do pagador deve ter até 120 caracteres.';
  end if;

  -- The existing validator takes this same transaction lock before checking balances.
  perform pg_catalog.pg_advisory_xact_lock(726461);
  if nullif(previous->>'arquivo_path', '') is not null and
     new.data->>'arquivo_path' is distinct from previous->>'arquivo_path' then
    raise exception 'O comprovante anterior deve ser preservado.';
  end if;
  if (jsonb_array_length(old_files) > 0 or nullif(previous->>'arquivo_path', '') is not null)
     and new.data->>'viagem_id' is distinct from previous->>'viagem_id' then
    raise exception 'Um pagamento com comprovante deve permanecer na viagem original.';
  end if;

  if new.data->>'comprovante_sha256' is distinct from previous->>'comprovante_sha256'
     and exists (
       select 1 from public.frota_records r
       cross join lateral jsonb_array_elements(coalesce(r.data->'comprovantes', '[]'::jsonb)) f
       where r.kind = 'pagamentos' and f->>'sha256' = new.data->>'comprovante_sha256'
     ) then
    raise exception 'Este comprovante já está vinculado a um pagamento.';
  end if;

  for position in 0..jsonb_array_length(files) - 1 loop
    file := files->position;
    if position < jsonb_array_length(old_files) then
      if file is distinct from old_files->position then
        raise exception 'Os comprovantes anteriores devem ser preservados.';
      end if;
      continue;
    end if;
    attachment_path := file->>'path';
    digest := file->>'sha256';
    if jsonb_typeof(file) <> 'object' or coalesce(digest, '') !~ '^[0-9a-f]{64}$'
       or length(coalesce(file->>'nome', '')) not between 1 and 255
       or not exists (select 1 from storage.objects o where o.bucket_id = 'frota-documentos'
                      and o.name = attachment_path and o.owner_id = auth.uid()::text) then
      raise exception 'Comprovante privado inválido.';
    end if;
    if 1 < (select count(*) from jsonb_array_elements(files) f
            where f->>'sha256' = digest or f->>'path' = attachment_path)
       or digest = new.data->>'comprovante_sha256'
       or attachment_path = new.data->>'arquivo_path'
       or exists (
         select 1 from public.frota_records r
         where r.kind in ('pagamentos', 'baixas')
         and (r.data->>'comprovante_sha256' = digest or r.data->>'arquivo_path' = attachment_path
           or exists (select 1 from jsonb_array_elements(coalesce(r.data->'comprovantes', '[]'::jsonb)) f
                      where f->>'sha256' = digest or f->>'path' = attachment_path))
       ) then
      raise exception 'Este comprovante já está vinculado a um pagamento.';
    end if;
  end loop;
  if jsonb_array_length(files) < jsonb_array_length(old_files) then
    raise exception 'Os comprovantes anteriores devem ser preservados.';
  end if;

  if files is distinct from old_files or new.data->>'arquivo_path' is distinct from previous->>'arquivo_path' then
    select coalesce(sum(jsonb_array_length(coalesce(r.data->'comprovantes', '[]'::jsonb))
                         + (nullif(r.data->>'arquivo_path', '') is not null)::integer), 0)
    into other_count from public.frota_records r
    where r.kind = 'pagamentos' and r.id <> new.id and r.data->>'viagem_id' = new.data->>'viagem_id';
    if other_count + jsonb_array_length(files) + (nullif(new.data->>'arquivo_path', '') is not null)::integer > 5 then
      raise exception 'A viagem pode ter até cinco comprovantes vinculados aos pagamentos.';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function martins_private.validate_payment_attachments() from public, anon, authenticated;

create trigger zzz_validate_payment_attachments
before insert or update on public.frota_records
for each row when (new.kind = 'pagamentos')
execute function martins_private.validate_payment_attachments();

-- The record SELECT policy already restricts drivers to their own payments.
create policy frota_payment_attachments_select on storage.objects
for select to authenticated
using (
  bucket_id = 'frota-documentos'
  and (select martins_private.driver_id()) is not null
  and exists (
    select 1 from public.frota_records r
    where r.kind = 'pagamentos'
      and r.data->'comprovantes' @> jsonb_build_array(jsonb_build_object('path', objects.name))
  )
);
