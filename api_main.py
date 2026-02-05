"""
Endpoint local via stdin/stdout para uso pela interface Next.js.
Entrada: JSON com { nome_produto, ncm_original, ncm_correto }
Saida: JSON com o mesmo retorno da main (sem prints).
"""
from __future__ import annotations

import json
import sys

from main import processar_produto


def _read_input() -> dict:
    raw = sys.stdin.read().strip()
    if not raw:
        return {}
    return json.loads(raw)


def main() -> None:
    # Garante saida UTF-8 no Windows
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    data = _read_input()

    if isinstance(data, dict) and isinstance(data.get("itens"), list):
        itens = data.get("itens") or []
        resultados = []
        for item in itens:
            nome_produto = str(item.get("nome_produto", "")).strip()
            ncm_original = str(item.get("ncm_original", "")).strip()
            ncm_correto = str(item.get("ncm_correto", "")).strip()

            if not nome_produto:
                resultados.append(
                    {
                        "entrada": item,
                        "erro": "Nome do produto é obrigatório.",
                    }
                )
                continue

            resultado = processar_produto(
                nome_produto=nome_produto,
                ncm_original=ncm_original,
                ncm_correto=ncm_correto,
                verbose=False,
            )
            resultados.append({"entrada": item, "resultado": resultado})

        print(json.dumps({"resultados": resultados}, ensure_ascii=False))
        return

    nome_produto = str(data.get("nome_produto", "")).strip()
    ncm_original = str(data.get("ncm_original", "")).strip()
    ncm_correto = str(data.get("ncm_correto", "")).strip()

    if not nome_produto:
        print(json.dumps({"erro": "Nome do produto é obrigatório."}, ensure_ascii=False))
        return

    resultado = processar_produto(
        nome_produto=nome_produto,
        ncm_original=ncm_original,
        ncm_correto=ncm_correto,
        verbose=False,
    )
    print(json.dumps(resultado, ensure_ascii=False))


if __name__ == "__main__":
    main()
