"""
Busca hibrida em nesh.txt e decisao KEEP/REPLACE para NCM.
"""
from __future__ import annotations

import csv
import json
import math
import os
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, List, Optional, Sequence, Tuple

from openai import OpenAI

from ncm_descricao import get_ncm_description

# --- Configuracao de paths ---
BASE_DIR = Path(__file__).resolve().parent
NESH_TXT_PATH = BASE_DIR / "nesh.txt"
NESH_CSV_PATH = BASE_DIR / "nesh_hibrida.csv"

# --- Carregamento de ambiente (.env) ---


def _carregar_env() -> None:
    env_path = BASE_DIR / ".env"
    if env_path.is_file():
        with open(env_path, encoding="utf-8") as f:
            for line in f:
                if line.strip() and not line.startswith("#") and "=" in line:
                    k, v = line.strip().split("=", 1)
                    if k not in os.environ:
                        os.environ[k] = v.strip('"\'')


_carregar_env()

# --- Configuracao OpenAI ---
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY")
CHAT_MODEL = os.environ.get("OPENAI_CHAT_MODEL", "o4-mini")
EMBED_MODEL = os.environ.get("OPENAI_EMBED_MODEL", "text-embedding-3-small")

# --- Configuracao de chunking e busca ---
MAX_CHUNK_CHARS = int(os.environ.get("NESH_CHUNK_CHARS", "1200"))
CHUNK_OVERLAP_CHARS = int(os.environ.get("NESH_CHUNK_OVERLAP_CHARS", "200"))
TOP_K = int(os.environ.get("NESH_TOP_K", "8"))
VECTOR_LIMIT = int(os.environ.get("NESH_VECTOR_LIMIT", "0"))  # 0 = sem limite
AUTO_BUILD_VECTORS = os.environ.get("NESH_AUTO_BUILD", "true").lower() in (
    "1",
    "true",
    "yes",
)


# --- Utilitarios ---
def _get_client() -> OpenAI:
    if not OPENAI_API_KEY:
        raise ValueError("OPENAI_API_KEY nao configurada.")
    return OpenAI(api_key=OPENAI_API_KEY)


def _read_nesh_text(path: Path) -> str:
    # Arquivo parece conter "\n" literal e possiveis problemas de encoding.
    raw = path.read_text(encoding="latin-1", errors="ignore")
    raw = raw.strip()
    # Remove aspas de inicio/fim, se existirem.
    if raw.startswith('"') and raw.endswith('"'):
        raw = raw[1:-1]
    # Troca sequencias literais por quebras reais.
    raw = raw.replace("\\r\\n", "\n").replace("\\n", "\n").replace("\\t", "\t")
    return raw


def _clean_text(text: str) -> str:
    text = text.lower()
    text = re.sub(r"[^a-z0-9\s]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def _chunk_text(text: str, max_chars: int, overlap: int) -> List[str]:
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks: List[str] = []
    current = ""
    for p in paragraphs:
        if not current:
            current = p
            continue
        if len(current) + 2 + len(p) <= max_chars:
            current = f"{current}\n\n{p}"
        else:
            chunks.append(current)
            if overlap > 0 and len(current) > overlap:
                current = current[-overlap:] + "\n\n" + p
            else:
                current = p
    if current:
        chunks.append(current)
    return chunks


def _embed_texts(client: OpenAI, texts: Sequence[str]) -> List[List[float]]:
    resp = client.embeddings.create(model=EMBED_MODEL, input=list(texts))
    return [item.embedding for item in resp.data]


def _cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na == 0 or nb == 0:
        return 0.0
    return dot / (na * nb)


STOPWORDS = {
    "a",
    "o",
    "as",
    "os",
    "de",
    "da",
    "do",
    "das",
    "dos",
    "em",
    "para",
    "por",
    "com",
    "sem",
    "e",
    "ou",
    "que",
    "nao",
    "sim",
}


def _keywords(text: str) -> List[str]:
    cleaned = _clean_text(text)
    toks = [t for t in cleaned.split(" ") if t and t not in STOPWORDS]
    return toks


@dataclass
class RuleChunk:
    chunk_id: int
    text: str
    text_clean: str
    embedding: List[float]


def build_nesh_vectors(
    txt_path: Path = NESH_TXT_PATH,
    csv_path: Path = NESH_CSV_PATH,
    limit: int = 0,
) -> int:
    """
    Vetoriza o nesh.txt e grava nesh_hibrida.csv.
    Retorna quantidade de chunks gravados.
    """
    if not txt_path.is_file():
        raise FileNotFoundError(f"Arquivo nao encontrado: {txt_path}")

    text = _read_nesh_text(txt_path)
    chunks = _chunk_text(text, MAX_CHUNK_CHARS, CHUNK_OVERLAP_CHARS)
    if limit and limit > 0:
        chunks = chunks[:limit]

    client = _get_client()
    rows: List[Tuple[int, str, str, str]] = []
    batch_size = 64
    for i in range(0, len(chunks), batch_size):
        batch = chunks[i : i + batch_size]
        embeddings = _embed_texts(client, batch)
        for j, (chunk_text, emb) in enumerate(zip(batch, embeddings), start=i):
            clean = _clean_text(chunk_text)
            rows.append((j, chunk_text, clean, json.dumps(emb)))

    with open(csv_path, "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["chunk_id", "text", "text_clean", "embedding"])
        writer.writerows(rows)

    return len(rows)


def _load_vectors(csv_path: Path = NESH_CSV_PATH) -> List[RuleChunk]:
    if not csv_path.is_file():
        return []
    chunks: List[RuleChunk] = []
    with open(csv_path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            chunks.append(
                RuleChunk(
                    chunk_id=int(row["chunk_id"]),
                    text=row["text"],
                    text_clean=row["text_clean"],
                    embedding=json.loads(row["embedding"]),
                )
            )
    return chunks


def _keyword_score(query_tokens: List[str], chunk_tokens: List[str]) -> float:
    if not query_tokens or not chunk_tokens:
        return 0.0
    set_q = set(query_tokens)
    set_c = set(chunk_tokens)
    overlap = len(set_q.intersection(set_c))
    return float(overlap)


def hybrid_search(
    query: str,
    top_k: int = TOP_K,
    csv_path: Path = NESH_CSV_PATH,
) -> List[RuleChunk]:
    if not csv_path.is_file() and AUTO_BUILD_VECTORS:
        build_nesh_vectors(limit=VECTOR_LIMIT)

    chunks = _load_vectors(csv_path)
    if not chunks:
        return []

    client = _get_client()
    query_embedding = _embed_texts(client, [query])[0]
    query_tokens = _keywords(query)

    kw_scores = []
    vec_scores = []
    for ch in chunks:
        kw = _keyword_score(query_tokens, _keywords(ch.text_clean))
        vec = _cosine_similarity(query_embedding, ch.embedding)
        # normaliza cosine [-1,1] -> [0,1]
        vec = (vec + 1.0) / 2.0
        kw_scores.append(kw)
        vec_scores.append(vec)

    max_kw = max(kw_scores) if kw_scores else 1.0
    scored = []
    for ch, kw, vec in zip(chunks, kw_scores, vec_scores):
        kw_norm = kw / max_kw if max_kw else 0.0
        score = 0.6 * vec + 0.4 * kw_norm
        scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [ch for _, ch in scored[:top_k]]


def _build_context(
    ncm_original: str,
    descricao_ncm_original: Optional[str],
    ncm_correto: str,
    descricao_ncm_correto: Optional[str],
    descricao_produto: str,
    ingredientes_texto: str,
    alergicos_info: str,
) -> Tuple[str, List[RuleChunk]]:
    if not descricao_ncm_original:
        descricao_ncm_original = get_ncm_description(ncm_original)
    if not descricao_ncm_correto:
        descricao_ncm_correto = get_ncm_description(ncm_correto)

    query = " ".join(
        [
            descricao_ncm_original or "",
            descricao_ncm_correto or "",
            descricao_produto or "",
            ingredientes_texto or "",
            alergicos_info or "",
        ]
    ).strip()

    rules = hybrid_search(query, top_k=TOP_K)

    contexto = "\n".join(
        [
            f"NCM_original ({ncm_original}): {descricao_ncm_original}",
            f"NCM_correto ({ncm_correto}): {descricao_ncm_correto}",
        ]
    )
    return contexto, rules


def decidir_keep_replace(
    ncm_original: str,
    descricao_ncm_original: Optional[str],
    ncm_correto: str,
    descricao_ncm_correto: Optional[str],
    descricao_produto: str,
    ingredientes_texto: str,
    alergicos_info: str,
) -> dict:
    """
    Retorna {"decisao": "KEEP"|"REPLACE", "contexto_usado": "...", "regras": [...]}
    """
    contexto, rules = _build_context(
        ncm_original,
        descricao_ncm_original,
        ncm_correto,
        descricao_ncm_correto,
        descricao_produto,
        ingredientes_texto,
        alergicos_info,
    )

    regras_texto = "\n\n".join(
        [f"[Regra {r.chunk_id}]\n{r.text}" for r in rules]
    )

    system_prompt = (
        "Voce e especialista em classificacao NCM. "
        "Use somente o contexto fornecido. "
        "Decida se o NCM_correto e o mais adequado (REPLACE) ou se o NCM_original "
        "e o mais adequado (KEEP). "
        "Responda SOMENTE em JSON valido, sem markdown."
    )

    user_prompt = f"""
Contexto NCM:
{contexto}

Produto:
- descricao_produto: {descricao_produto}
- ingredientes_texto: {ingredientes_texto}
- alergicos_info: {alergicos_info}

Regras relevantes (nesh.txt):
{regras_texto}

Formato esperado:
{{
  "decisao": "KEEP ou REPLACE",
  "motivacao": "explique de forma objetiva o porque da decisao"
}}
"""

    client = _get_client()
    resp = client.chat.completions.create(
        model=CHAT_MODEL,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    )
    content = (resp.choices[0].message.content or "").strip()
    decisao = "KEEP"
    motivacao = ""
    try:
        data = json.loads(content)
        decisao = str(data.get("decisao", "")).strip().upper() or "KEEP"
        motivacao = str(data.get("motivacao", "")).strip()
    except Exception:
        upper = content.upper()
        if "KEEP" in upper and "REPLACE" in upper:
            decisao = "KEEP" if upper.find("KEEP") < upper.find("REPLACE") else "REPLACE"
        elif "KEEP" in upper:
            decisao = "KEEP"
        elif "REPLACE" in upper:
            decisao = "REPLACE"
        motivacao = content.strip()

    return {
        "decisao": decisao,
        "motivacao": motivacao,
        "contexto_usado": contexto,
        "regras": [r.chunk_id for r in rules],
    }


def _teste_rapido() -> None:
    exemplo = {
        "ncm_original": "18063210",
        "descricao_ncm_original": None,
        "ncm_correto": "17049010",
        "descricao_ncm_correto": None,
        "descricao_produto": "Tablete de chocolate branco Arcor combinado com confeitos Rocklets.",
        "ingredientes_texto": (
            "Açúcar, manteiga de cacau, leite integral em pó, gordura vegetal, "
            "soro de leite em pó, permeado de soro de leite em pó, "
            "emulsificantes: lecitina de soja e ésteres de poliglicerol com "
            "ácido ricinoléico interesterificado e aromatizante."
        ),
        "alergicos_info": (
            "Contém derivados de soja e leite e pode conter trigo, cevada, "
            "aveia, centeio, amendoim, amêndoa, avelãs, nozes, "
            "castanha-de-caju, castanha-do-pará, coco e látex natural. "
            "Contém lactose. Contém glúten."
        ),
    }
    resultado = decidir_keep_replace(**exemplo)
    print(json.dumps(resultado, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    # Ao rodar, gera vetores se necessario e executa um teste simples.
    if AUTO_BUILD_VECTORS and not NESH_CSV_PATH.is_file():
        total = build_nesh_vectors(limit=VECTOR_LIMIT)
        print(f"[ok] Vetores gerados: {total} chunks")
    _teste_rapido()
