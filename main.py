"""
Script principal: coleta nome do produto e NCMs, enriquece o produto e busca descrições NCM.
Entrada: nome do produto, ncm_original, ncm_correto
Saída: resultados do enriquecimento (nome, descrição, ingredientes, etc.) e descrições NCM.
"""

import json
from enriquecimento import pesquisar_detalhes_produto
from ncm_descricao import get_ncm_description
from busca_nesh import decidir_keep_replace


def processar_produto(
    nome_produto: str,
    ncm_original: str,
    ncm_correto: str,
    verbose: bool = True,
):
    # 1. Enriquecimento do produto (web search via OpenAI)
    resultado_enriquecimento = pesquisar_detalhes_produto(
        nome_produto,
        verbose=verbose,
    )

    # 2. Descrições NCM (original e correto)
    if verbose:
        print("[*] Buscando descrições NCM...")
    descricao_ncm_original = get_ncm_description(ncm_original)
    descricao_ncm_correto = get_ncm_description(ncm_correto)

    # 3. Decisão KEEP/REPLACE (busca híbrida NESH)
    descricao_produto = (
        resultado_enriquecimento.get("Descricao")
        or resultado_enriquecimento.get("Nome_Oficial")
        or nome_produto
    )
    ingredientes_texto = resultado_enriquecimento.get("Ingredientes_Texto") or ""
    alergicos_info = resultado_enriquecimento.get("Alergicos_Info") or ""

    resultado_decisao = decidir_keep_replace(
        ncm_original=ncm_original,
        descricao_ncm_original=descricao_ncm_original,
        ncm_correto=ncm_correto,
        descricao_ncm_correto=descricao_ncm_correto,
        descricao_produto=descricao_produto,
        ingredientes_texto=ingredientes_texto,
        alergicos_info=alergicos_info,
    )

    if verbose:
        # --- Apresentação de todos os resultados ---
        print("\n" + "=" * 60)
        print("  RESULTADOS DO ENRIQUECIMENTO (enriquecimento.py)")
        print("=" * 60)
        for chave, valor in resultado_enriquecimento.items():
            if valor is None or (isinstance(valor, str) and valor.strip() == ""):
                valor = "(não informado)"
            print(f"\n  {chave}:")
            if isinstance(valor, dict):
                print(
                    "    "
                    + json.dumps(valor, indent=4, ensure_ascii=False).replace(
                        "\n", "\n    "
                    )
                )
            else:
                print(f"    {str(valor).strip()}")

        print("\n" + "=" * 60)
        print("  RESULTADOS NCM (ncm_descricao.py)")
        print("=" * 60)
        print(f"\n  descricao_ncm_original ({ncm_original or '(vazio)'}):")
        print(f"    {descricao_ncm_original}")
        print(f"\n  descricao_ncm_correto ({ncm_correto or '(vazio)'}):")
        print(f"    {descricao_ncm_correto}")
        print()

        print("=" * 60)
        print("  DECISAO NCM (busca_nesh.py)")
        print("=" * 60)
        print(f"\n  decisao: {resultado_decisao.get('decisao')}")
        motivacao = resultado_decisao.get("motivacao") or "(não informado)"
        print(f"  motivacao: {motivacao}")
        print()

    # Retorno estruturado para uso programático
    return {
        "enriquecimento": resultado_enriquecimento,
        "descricao_ncm_original": descricao_ncm_original,
        "descricao_ncm_correto": descricao_ncm_correto,
        "decisao_ncm": resultado_decisao,
    }


def main():
    print("=" * 60)
    print("  Entrada de dados")
    print("=" * 60)

    nome_produto = input("Nome do produto: ").strip()
    ncm_original = input("NCM original: ").strip()
    ncm_correto = input("NCM correto: ").strip()

    if not nome_produto:
        print("Nome do produto é obrigatório.")
        return

    processar_produto(
        nome_produto=nome_produto,
        ncm_original=ncm_original,
        ncm_correto=ncm_correto,
        verbose=True,
    )


if __name__ == "__main__":
    main()
