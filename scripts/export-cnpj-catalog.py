"""Export a compact STAR 90 catalog from the public rictom/cnpj-sqlite database."""

import argparse
import json
import re
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("database", type=Path, help="cnpj.db gerado pelo projeto cnpj-sqlite")
parser.add_argument("output", type=Path, help="arquivo JSON de saída")
parser.add_argument("--mes", required=True, help="competência dos arquivos da Receita, AAAA-MM")
parser.add_argument("--uf", required=True)
parser.add_argument("--municipio", required=True, help="código do município na base da Receita")
parser.add_argument("--segmento", required=True, help="rótulo do recorte no STAR 90")
parser.add_argument("--cnae", required=True, nargs="+", help="códigos principais com sete dígitos")
parser.add_argument("--nome-contem", help="filtro opcional de nome quando o CNAE for mais amplo que o recorte")
parser.add_argument("--limite", type=int, default=1000)
args = parser.parse_args()
state = args.uf.upper()
if (
    not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])", args.mes)
    or not re.fullmatch(r"[A-Z]{2}", state)
    or not re.fullmatch(r"\d{4}", args.municipio)
    or not all(re.fullmatch(r"\d{7}", code) for code in args.cnae)
    or not 1 <= args.limite <= 10000
    or not 1 <= len(args.segmento.strip()) <= 100
):
    parser.error("Confira mês, UF, código do município, segmento, CNAEs e limite.")

database = args.database.resolve()
output = args.output.resolve()
if database == output:
    parser.error("Escolha um arquivo de saída diferente do banco.")
db_uri = database.as_uri() + "?mode=ro"
with sqlite3.connect(db_uri, uri=True) as db:
    city = db.execute("SELECT descricao FROM municipio WHERE codigo=?", (args.municipio,)).fetchone()
    if not city:
        parser.error("Código de município ausente na base.")
    cnaes = ",".join("?" for _ in args.cnae)
    name_filter = args.nome_contem.strip().upper() if args.nome_contem else ""
    rows = db.execute(
        f"""SELECT e.cnpj, coalesce(nullif(trim(e.nome_fantasia),''), trim(p.razao_social)), c.descricao
          FROM estabelecimento e
          JOIN empresas p ON p.cnpj_basico=e.cnpj_basico
          JOIN cnae c ON c.codigo=e.cnae_fiscal
          WHERE e.uf=? AND e.municipio=? AND e.situacao_cadastral='02'
            AND e.cnae_fiscal IN ({cnaes})
            AND (?='' OR instr(upper(coalesce(e.nome_fantasia,'') || ' ' || p.razao_social),?)>0)
          ORDER BY e.cnpj LIMIT ?""",
        (state, args.municipio, *args.cnae, name_filter, name_filter, args.limite),
    ).fetchall()

companies = [
    {"cnpj": cnpj, "name": name[:160].strip(), "industry": activity[:160].strip()}
    for cnpj, name, activity in rows
    if cnpj and re.fullmatch(r"[A-Z0-9]{12}\d{2}", cnpj) and name and activity
]
if not companies:
    parser.error("Nenhuma empresa ativa corresponde aos filtros informados.")
section = {"segment": args.segmento.strip(), "city": city[0].title(), "state": state, "companies": companies}
with output.open("w", encoding="utf-8") as file:
    json.dump({"month": args.mes, "sections": [section]}, file, ensure_ascii=False, indent=2)
    file.write("\n")
print(f"{len(companies)} empresas exportadas para {output}")
