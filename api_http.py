"""
API HTTP (FastAPI) para deploy em Railway, Render, etc.
Expõe POST /avaliar com o mesmo contrato do api_main (stdin/stdout).
Use: uvicorn api_http:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from main import processar_produto


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield


app = FastAPI(title="Validator NCM Agente", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "ok", "endpoint": "POST /avaliar"}


@app.post("/avaliar")
def avaliar(body: dict):
    """Aceita um item { nome_produto, ncm_original, ncm_correto } ou { itens: [...] }."""
    if isinstance(body.get("itens"), list):
        itens = body.get("itens") or []
        resultados = []
        for item in itens:
            nome_produto = str(item.get("nome_produto", "")).strip()
            ncm_original = str(item.get("ncm_original", "")).strip()
            ncm_correto = str(item.get("ncm_correto", "")).strip()
            if not nome_produto:
                resultados.append(
                    {"entrada": item, "erro": "Nome do produto é obrigatório."}
                )
                continue
            resultado = processar_produto(
                nome_produto=nome_produto,
                ncm_original=ncm_original,
                ncm_correto=ncm_correto,
                verbose=False,
            )
            resultados.append({"entrada": item, "resultado": resultado})
        return {"resultados": resultados}

    nome_produto = str(body.get("nome_produto", "")).strip()
    ncm_original = str(body.get("ncm_original", "")).strip()
    ncm_correto = str(body.get("ncm_correto", "")).strip()
    if not nome_produto:
        return {"erro": "Nome do produto é obrigatório."}
    resultado = processar_produto(
        nome_produto=nome_produto,
        ncm_original=ncm_original,
        ncm_correto=ncm_correto,
        verbose=False,
    )
    return resultado
