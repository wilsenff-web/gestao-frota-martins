-- Prevent two admins from creating the same weekly KM charge concurrently.
-- The existing frota_records RLS policies still restrict pendencias writes to admins.
create unique index if not exists frota_records_weekly_km_charge_unique
  on public.frota_records ((data->>'fechamento_km_chave'))
  where kind = 'pendencias'
    and data->>'origem' = 'fechamento_km_semanal';
