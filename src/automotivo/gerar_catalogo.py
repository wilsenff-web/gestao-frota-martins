"""Gera a carga SQL exclusivamente a partir do catálogo versionado."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
MIGRATION = ROOT.parents[1] / 'supabase/migrations/20261203134000_automotive_catalog.sql'


def sql(value):
    return "'" + value.replace("'", "''") + "'"


def main():
    rows = []
    for line in (ROOT / 'catalogo.txt').read_text(encoding='utf-8').splitlines():
        if line.startswith('['):
            categoria = line[1:-1]
        elif line:
            rows.extend((categoria, nome) for nome in sorted(line.split('|'), key=str.casefold))
    assert len(rows) == len(set(rows)) == 510, len(rows)
    services = ',\n'.join(f'  ({sql(categoria)},{sql(nome)})' for categoria, nome in rows)
    MIGRATION.write_text(f"""-- Gerado por src/automotivo/gerar_catalogo.py.
begin;
insert into public.auto_servicos (categoria, nome) values
{services};
commit;
""", encoding='utf-8')


if __name__ == '__main__':
    main()
