"""
Módulo de enriquecimento de produtos: busca detalhes (ingredientes, descrição)
via API OpenAI com foco em QUALIDADE e PRECISÃO TÉCNICA.
"""
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, Optional

from openai import OpenAI

# --- Carregamento de Ambiente ---


def _carregar_env() -> None:
    env_path = Path(__file__).resolve().parent / ".env"
    if env_path.is_file():
        with open(env_path, encoding="utf-8") as f:
            for line in f:
                if line.strip() and not line.startswith("#") and "=" in line:
                    k, v = line.strip().split("=", 1)
                    if k not in os.environ:
                        os.environ[k] = v.strip('"\'')


_carregar_env()

# --- Configuração ---
API_KEY = os.environ.get("OPENAI_API_KEY")
# Modelo padrão (sem busca web). Com USAR_WEB_SEARCH, usa modelo de busca.
MODELO = os.environ.get("OPENAI_MODEL", "gpt-4o")
# Modelos com busca web integrada: gpt-4o-search-preview, gpt-4o-mini-search-preview
MODELO_WEB_SEARCH = os.environ.get("OPENAI_MODEL_WEB", "gpt-4o-search-preview")
TIMEOUT_SEGUNDOS = int(os.environ.get("OPENAI_TIMEOUT", "180"))
MAX_TENTATIVAS = int(os.environ.get("OPENAI_MAX_RETRIES", "2"))
USAR_WEB_SEARCH = os.environ.get(
    "OPENAI_WEB_SEARCH", "true").lower() in ("1", "true", "yes")
USAR_JSON_MODE = os.environ.get(
    "OPENAI_JSON_MODE", "true").lower() in ("1", "true", "yes")

_CLIENTE: Optional[OpenAI] = None


def _obter_cliente() -> OpenAI:
    if not API_KEY:
        raise ValueError("OPENAI_API_KEY não configurada.")
    global _CLIENTE
    if _CLIENTE is None:
        _CLIENTE = OpenAI(api_key=API_KEY)
    return _CLIENTE


def _extrair_json(texto: str) -> Dict[str, Any]:
    """Limpeza robusta para garantir extração de JSON válido."""
    texto = texto.strip()
    # Remove blocos de código markdown
    if "```" in texto:
        texto = re.sub(r"```json|```", "", texto).strip()

    try:
        return json.loads(texto)
    except json.JSONDecodeError:
        # Fallback: tenta isolar o primeiro objeto JSON (do primeiro "{" ao último "}")
        ini = texto.find("{")
        fim = texto.rfind("}")
        if ini != -1 and fim != -1 and fim > ini:
            return json.loads(texto[ini: fim + 1])
        raise


def _normalizar_saida(nome_produto: str, data: Dict[str, Any]) -> Dict[str, Any]:
    """Garante a presença dos campos esperados, sem inventar dados."""
    base = {
        "Nome_Oficial": None,
        "Descricao": None,
        "Ingredientes_Texto": None,
        "Alergicos_Info": None,
        "Peso_Liquido": None,
        "Confianca_Dados": None,
    }
    base.update({k: data.get(k) for k in base})
    if base["Nome_Oficial"] is None:
        base["Nome_Oficial"] = nome_produto
    return base


def _construir_prompt_qualidade(nome_produto: str) -> str:
    """
    Prompt estruturado para pesquisa investigativa e validação de dados.
    """
    return f"""
    ATUE COMO: Engenheiro de Alimentos e Especialista em Dados de Varejo.
    
    TAREFA: Realizar uma investigação técnica rigorosa sobre o produto: "{nome_produto}".
    
    DIRETRIZES DE PESQUISA (WEB SEARCH):
    1. PRIORIDADE MÁXIMA: Encontre a ficha técnica no site oficial do fabricante (ex: Nestlé, Unilever, Arcor).
    2. SECUNDÁRIO: Se não houver site do fabricante, busque em grandes varejistas (Pão de Açúcar, Carrefour, Amazon) que exibam foto do rótulo.
    3. VALIDAÇÃO: Compare pelo menos 2 fontes se possível. Se houver divergência, confie na fonte mais recente ou oficial.
    4. ALERTA: Se o produto for uma variante específica (ex: "Chocolate Branco" vs "Ao Leite"), certifique-se de não pegar os dados da versão errada.
    
    FORMATO DE RESPOSTA (JSON PURO):
    Retorne APENAS um objeto JSON com a seguinte estrutura estrita:
    {{
        "Nome_Oficial": "Nome completo e correto conforme embalagem",
        "Descricao": "Descrição do produto",
        "Ingredientes_Texto": "Lista completa e fiel de ingredientes",
        "Alergicos_Info": "Texto específico de alertas (ex: Contém Glúten, Pode conter amendoim)",
        "Peso_Liquido": "Peso identificado (ex: 80g, 1kg)",
        "Confianca_Dados": "Alta/Media/Baixa"
    }}
    
    Se não encontrar informações confiáveis, preencha os campos com null, não invente dados.
    """


def pesquisar_detalhes_produto(
    nome_produto: str,
    verbose: bool = True,
) -> Dict[str, Any]:
    if verbose:
        print(f"[*] 🔍 Investigando: {nome_produto}...")
    inicio = time.perf_counter()
    cliente = _obter_cliente()
    prompt = _construir_prompt_qualidade(nome_produto)

    # Web search na Chat Completions: usa modelos específicos + web_search_options.
    # Modelos disponíveis: gpt-4o-search-preview, gpt-4o-mini-search-preview (Tier 1+).
    # Tier Free não tem acesso; configure OPENAI_WEB_SEARCH=false para desativar.
    # NOTA: gpt-4o-search-preview não aceita parâmetro 'temperature' (incompatível).
    model = MODELO_WEB_SEARCH if USAR_WEB_SEARCH else MODELO
    web_opts = {"web_search_options": {}} if USAR_WEB_SEARCH else {}
    # temperature só é aceito por modelos convencionais (gpt-4o, etc.), não pelos de busca
    temp_opts = {"temperature": 0.2} if not USAR_WEB_SEARCH else {}

    for tentativa in range(1, MAX_TENTATIVAS + 1):
        try:
            params = {
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "timeout": TIMEOUT_SEGUNDOS,
                **web_opts,
                **temp_opts,
            }
            # json_object não é compatível com web_search; usar só sem busca.
            if USAR_JSON_MODE and not USAR_WEB_SEARCH:
                params["response_format"] = {"type": "json_object"}

            response = cliente.chat.completions.create(**params)

            # O modelo pode retornar o texto diretamente ou chamar a tool e depois o texto.
            # No modo simplificado, pegamos o conteúdo final.
            conteudo_resposta = response.choices[0].message.content

            if not conteudo_resposta:
                # Se vier vazio, pode ser que ele parou numa tool_call sem resposta final (edge case)
                raise ValueError("Modelo não gerou texto final.")

            data = _extrair_json(conteudo_resposta)
            data = _normalizar_saida(nome_produto, data)

            tempo = time.perf_counter() - inicio
            if verbose:
                print(f"[✅] Sucesso: {nome_produto} ({tempo:.1f}s)")
            return data

        except Exception as e:
            if verbose:
                print(
                    f"[⚠️] Tentativa {tentativa} falhou para {nome_produto}: {e}"
                )
            if tentativa == MAX_TENTATIVAS:
                return {
                    "Nome_Oficial": nome_produto,
                    "Erro": str(e),
                    "Confianca_Dados": "Zero"
                }
            time.sleep(2)


if __name__ == "__main__":
    # Teste com um produto que exige diferenciação (Branco vs Preto vs Meio Amargo)
    prod = "CHOCOLATE ARCOR ROCKLETS BRANCO 80G"
    res = pesquisar_detalhes_produto(prod)
    print("\n📦 DADOS ENRIQUECIDOS:")
    print(json.dumps(res, indent=4, ensure_ascii=False))
