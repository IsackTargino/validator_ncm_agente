import OpenAI from "openai";

const getClient = () => {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY não configurada.");
  return new OpenAI({ apiKey: key });
};

const model = process.env.OPENAI_MODEL ?? "gpt-4o";
const jsonMode = process.env.OPENAI_JSON_MODE !== "false";

function extractJson(text: string): Record<string, unknown> {
  let t = text.trim();
  t = t.replace(/```json|```/g, "").trim();
  try {
    return JSON.parse(t) as Record<string, unknown>;
  } catch {
    const ini = t.indexOf("{");
    const fim = t.lastIndexOf("}");
    if (ini !== -1 && fim > ini) return JSON.parse(t.slice(ini, fim + 1)) as Record<string, unknown>;
    throw new Error("Resposta não é JSON válido.");
  }
}

const baseFields = {
  Nome_Oficial: null,
  Descricao: null,
  Ingredientes_Texto: null,
  Alergicos_Info: null,
  Peso_Liquido: null,
  Confianca_Dados: null,
};

function buildPrompt(nomeProduto: string): string {
  return `ATUE COMO: Engenheiro de Alimentos e Especialista em Dados de Varejo.

TAREFA: Realizar uma investigação técnica rigorosa sobre o produto: "${nomeProduto}".

DIRETRIZES:
1. Prioridade: ficha técnica no site oficial do fabricante.
2. Secundário: grandes varejistas com foto do rótulo.
3. Compare 2 fontes se possível; em divergência, prefira fonte oficial ou mais recente.
4. Variantes (ex: Chocolate Branco vs Ao Leite): não confunda com a versão errada.

FORMATO: Retorne APENAS um objeto JSON com esta estrutura:
{
  "Nome_Oficial": "Nome completo conforme embalagem",
  "Descricao": "Descrição do produto",
  "Ingredientes_Texto": "Lista completa de ingredientes",
  "Alergicos_Info": "Alertas (ex: Contém Glúten, Pode conter amendoim)",
  "Peso_Liquido": "Peso (ex: 80g, 1kg)",
  "Confianca_Dados": "Alta/Media/Baixa"
}

Se não encontrar informações confiáveis, use null nos campos; não invente dados.`;
}

export type EnriquecimentoResult = {
  Nome_Oficial: string | null;
  Descricao: string | null;
  Ingredientes_Texto: string | null;
  Alergicos_Info: string | null;
  Peso_Liquido: string | null;
  Confianca_Dados: string | null;
  Erro?: string;
};

export async function pesquisarDetalhesProduto(nomeProduto: string): Promise<EnriquecimentoResult> {
  const client = getClient();
  const prompt = buildPrompt(nomeProduto);
  try {
    const params: Parameters<typeof client.chat.completions.create>[0] = {
      model,
      messages: [{ role: "user", content: prompt }],
    };
    if (jsonMode) (params as Record<string, unknown>).response_format = { type: "json_object" };
    const res = await client.chat.completions.create(params);
    const content = res.choices[0]?.message?.content;
    if (!content) throw new Error("Modelo não gerou texto.");
    const data = extractJson(content) as Record<string, unknown>;
    const out: EnriquecimentoResult = { ...baseFields } as EnriquecimentoResult;
    for (const k of Object.keys(baseFields)) {
      const v = data[k];
      (out as Record<string, unknown>)[k] = v != null ? v : (baseFields as Record<string, unknown>)[k];
    }
    if (out.Nome_Oficial == null) out.Nome_Oficial = nomeProduto;
    return out;
  } catch (e) {
    return {
      ...baseFields,
      Nome_Oficial: nomeProduto,
      Erro: e instanceof Error ? e.message : String(e),
      Confianca_Dados: "Zero",
    } as EnriquecimentoResult;
  }
}
