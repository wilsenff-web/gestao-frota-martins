insert into public.auto_servicos (categoria, nome)
values ('Elétrica e eletrônica', 'Substituir correia do alternador')
on conflict (categoria, nome) do nothing;
