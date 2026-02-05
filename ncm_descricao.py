"""
Módulo para busca de descrições de NCM com hierarquia (Capítulo, Posição, Subposição, Item).
Utiliza descricao_ncm.csv e cache para eficiência.
"""

import pandas as pd
from pathlib import Path
from functools import lru_cache
import re

# Caminho padrão do CSV (mesmo diretório do script)
_BASE_DIR = Path(__file__).resolve().parent


def _default_csv_path() -> Path:
    """Usa descricao_ncm.csv; se não existir, fallback para tabela_ncm.csv."""
    p = _BASE_DIR / "descricao_ncm.csv"
    if p.is_file():
        return p
    fallback = _BASE_DIR / "tabela_ncm.csv"
    return fallback if fallback.is_file() else p


def _normalize_ncm_code(value) -> str:
    """
    Normaliza o código NCM para string de 8 dígitos, preservando zeros à esquerda.
    Aceita int ou string; remove pontos e espaços; preenche com zeros à esquerda (zfill) se necessário.
    """
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    s = str(int(value)) if isinstance(value, (int, float)) else str(value)
    s = re.sub(r"[\s.]", "", s).strip()
    if not s or not s.isdigit():
        return ""
    # Sempre 8 dígitos: zeros à esquerda (zfill) quando necessário
    return s[:8].zfill(8) if len(s) <= 8 else s[:8]


def _normalize_csv_code(codigo) -> str:
    """
    Normaliza um código do CSV (ex: '01', '01.01', '0101.90.00') para chave de 8 dígitos.
    """
    if codigo is None or (isinstance(codigo, float) and pd.isna(codigo)):
        return ""
    s = str(codigo).strip()
    s = re.sub(r"[\s.]", "", s)
    if not s or not s.isdigit():
        return ""
    return s[:8].ljust(8, "0")


def _find_header_row(df_raw: pd.DataFrame) -> int:
    """Encontra o índice da linha que contém o cabeçalho 'Código' (ou similar)."""
    for i in range(min(10, len(df_raw))):
        row = df_raw.iloc[i]
        for v in row:
            try:
                s = str(v).strip().lower() if pd.notna(v) else ""
            except Exception:
                s = ""
            if "codigo" in s or "código" in s:
                return i
    return 0


def _load_dataframe(csv_path: Path) -> pd.DataFrame:
    """
    Carrega o CSV de NCM de forma robusta: detecta linha de cabeçalho e usa colunas Código/Descrição.
    """
    df_raw = pd.read_csv(csv_path, encoding="utf-8", dtype=str, header=None)
    header_idx = _find_header_row(df_raw)
    df = pd.read_csv(csv_path, encoding="utf-8", dtype=str, header=header_idx)
    df = df.rename(columns=lambda c: str(c).strip())
    # Mapear possíveis nomes de coluna
    cod_col = None
    desc_col = None
    for col in df.columns:
        c = col.lower()
        if "código" in c or "codigo" in c or c == "code":
            cod_col = col
        if "descrição" in c or "descricao" in c or "desc" in c:
            desc_col = col
    if cod_col is None:
        cod_col = df.columns[0]
    if desc_col is None:
        desc_col = df.columns[1]
    return df[[cod_col, desc_col]].rename(columns={cod_col: "codigo", desc_col: "descricao"})


@lru_cache(maxsize=1)
def _get_ncm_lookup(csv_path_str: str) -> dict:
    """
    Carrega o CSV e constrói um dicionário normalizado código (8 dígitos) -> descrição.
    Cache com lru_cache(maxsize=1): o path é string para ser hasheable.
    Códigos do CSV são normalizados (ex.: 01.01 -> 01010000) para busca hierárquica.
    """
    csv_path = Path(csv_path_str)
    if not csv_path.is_file():
        return {}
    df = _load_dataframe(csv_path)
    lookup = {}
    for _, row in df.iterrows():
        cod = row.get("codigo", "")
        desc = row.get("descricao", "")
        if pd.isna(desc):
            desc = ""
        else:
            desc = str(desc).strip()
        norm = _normalize_csv_code(cod)
        if not norm:
            continue
        lookup[norm] = desc
    return lookup


def get_ncm_description(
    ncm_code: str | int,
    csv_path: Path | str | None = None,
) -> str:
    """
    Retorna a descrição formatada do NCM com a hierarquia (Capítulo, Posição, Subposição, Item)
    separada por " / ".

    Parâmetros
    ----------
    ncm_code : str | int
        Código NCM (aceita string ou int; sempre tratado como string de 8 dígitos, zeros à esquerda preservados).
    csv_path : Path | str | None
        Caminho do CSV. Se None, usa descricao_ncm.csv no mesmo diretório do script.

    Retornos
    --------
    str
        Exemplo: "Animais vivos. / Cavalos, asininos e muares, vivos. / - Outros"
        ou "NCM não encontrado" se o código não existir no CSV.
    """
    path = Path(csv_path) if csv_path else _default_csv_path()
    path_str = str(Path(path).resolve())
    lookup = _get_ncm_lookup(path_str)

    ncm = _normalize_ncm_code(ncm_code)
    if not ncm or len(ncm) != 8:
        return "NCM não encontrado"

    # Níveis hierárquicos: 2 (Capítulo), 4 (Posição), 6 (Subposição), 8 (Item)
    parts = []
    seen = set()
    for length in (2, 4, 6, 8):
        key = ncm[:length].ljust(8, "0")
        desc = lookup.get(key, "").strip()
        if desc and desc not in seen:
            parts.append(desc)
            seen.add(desc)

    if not parts:
        return "NCM não encontrado"
    return " / ".join(parts)


if __name__ == "__main__":
    # Testes rápidos ao executar: python ncm_descricao.py
    print("Testando get_ncm_description()\n")
    testes = [
        ("01019000", "string (exemplo do enunciado)"),
        (1019000, "int 7 dígitos"),
        ("01012100", "outro NCM válido"),
        ("99999999", "NCM inexistente"),
    ]
    for cod, nome in testes:
        resultado = get_ncm_description(cod)
        print(f"  {nome}: {cod!r}")
        print(f"    -> {resultado}\n")
