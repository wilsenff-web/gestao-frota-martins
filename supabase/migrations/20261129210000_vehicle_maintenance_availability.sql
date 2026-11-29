create or replace function martins_private.guard_vehicle_maintenance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_data jsonb;
  vehicle_id text;
begin
  previous_data := case when tg_op = 'UPDATE' then old.data else '{}'::jsonb end;

  if new.kind = 'viagens' and new.data->>'status' = 'Em andamento' then
    vehicle_id := new.data->>'veiculo_id';
    if previous_data->>'status' is distinct from 'Em andamento'
       or previous_data->>'veiculo_id' is distinct from vehicle_id then
      perform pg_advisory_xact_lock(726461);
      if exists (
        select 1 from public.frota_records r
        where r.kind = 'veiculos' and r.id = vehicle_id
          and r.data->>'situacao' = 'Manutenção'
      ) then
        raise exception 'Veículo em manutenção. Solicite a liberação ao administrador.';
      end if;
    end if;
  elsif new.kind = 'veiculos' and new.data->>'situacao' = 'Manutenção'
        and previous_data->>'situacao' is distinct from 'Manutenção' then
    perform pg_advisory_xact_lock(726461);
    if exists (
      select 1 from public.frota_records r
      where r.kind = 'viagens' and r.data->>'veiculo_id' = new.id
        and r.data->>'status' = 'Em andamento'
    ) then
      raise exception 'Conclua a viagem em andamento antes de colocar o veículo em manutenção.';
    end if;
  end if;
  return new;
end;
$$;

create trigger zz_vehicle_maintenance_guard
before insert or update on public.frota_records
for each row execute function martins_private.guard_vehicle_maintenance();
