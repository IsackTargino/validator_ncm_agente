/**
 * Backend de avaliação NCM:
 * - Se API_URL estiver definida → chama a API Python (HTTP).
 * - Caso contrário → roda a lógica em TypeScript (funciona no Vercel sem Python).
 */
import { processarProduto } from "@/lib/processarProduto";

const API_URL = process.env.API_URL?.replace(/\/$/, "");

export type Entrada = {
  nome_produto?: string;
  ncm_original?: string;
  ncm_correto?: string;
};

/** Chamada por HTTP à API Python (quando API_URL está configurada). */
async function callViaHttp(body: object): Promise<string> {
  const url = `${API_URL}/avaliar`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(text || `API retornou ${res.status}`);
  return text;
}

/** Roda a lógica em TypeScript (Node/Vercel): um item ou lote. */
async function runInNode(body: object): Promise<string> {
  const itens = (body as { itens?: Entrada[] }).itens;
  if (Array.isArray(itens)) {
    const resultados: Array<{ entrada?: Entrada; resultado?: unknown; erro?: string }> = [];
    for (const item of itens) {
      const nome = String(item?.nome_produto ?? "").trim();
      if (!nome) {
        resultados.push({ entrada: item, erro: "Nome do produto é obrigatório." });
        continue;
      }
      try {
        const resultado = await processarProduto({
          nome_produto: nome,
          ncm_original: String(item?.ncm_original ?? "").trim(),
          ncm_correto: String(item?.ncm_correto ?? "").trim(),
        });
        resultados.push({ entrada: item, resultado });
      } catch (e) {
        resultados.push({
          entrada: item,
          erro: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return JSON.stringify({ resultados });
  }

  const nome = String((body as Entrada).nome_produto ?? "").trim();
  if (!nome) return JSON.stringify({ erro: "Nome do produto é obrigatório." });

  const resultado = await processarProduto({
    nome_produto: nome,
    ncm_original: String((body as Entrada).ncm_original ?? "").trim(),
    ncm_correto: String((body as Entrada).ncm_correto ?? "").trim(),
  });
  return JSON.stringify(resultado);
}

/**
 * Avalia um item ou lote.
 * Usa API_URL (HTTP) se definida; senão usa a implementação em TypeScript (roda no Vercel).
 */
export async function runPythonBackend(body: object): Promise<string> {
  if (API_URL) return callViaHttp(body);
  return runInNode(body);
}
