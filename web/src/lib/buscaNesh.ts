import fs from "fs";
import { parse } from "csv-parse/sync";
import OpenAI from "openai";
import { getNcmDescription } from "./ncmDescricao";
import { getNeshHibridaPath } from "./dataPath";

const EMBED_MODEL = process.env.OPENAI_EMBED_MODEL ?? "text-embedding-3-small";
const CHAT_MODEL = process.env.OPENAI_CHAT_MODEL ?? "gpt-4o-mini";
const TOP_K = parseInt(process.env.NESH_TOP_K ?? "8", 10);

function getClient(): OpenAI {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("OPENAI_API_KEY não configurada.");
  return new OpenAI({ apiKey: key });
}

type RuleChunk = { chunk_id: number; text: string; text_clean: string; embedding: number[] };

function loadVectors(): RuleChunk[] {
  const p = getNeshHibridaPath();
  if (!fs.existsSync(p)) return [];
  const raw = fs.readFileSync(p, "utf-8");
  let rows: Record<string, string>[];
  try {
    rows = parse(raw, { columns: true, skip_empty_lines: true, relax_column_count: true, trim: true });
  } catch {
    return [];
  }
  const chunks: RuleChunk[] = [];
  for (const row of rows) {
    const chunkId = parseInt(row.chunk_id ?? "0", 10);
    const text = (row.text ?? "").replace(/\\n/g, "\n").trim();
    const textClean = (row.text_clean ?? "").trim();
    let embedding: number[] = [];
    try {
      embedding = JSON.parse(row.embedding ?? "[]") as number[];
    } catch {
      continue;
    }
    if (embedding.length === 0) continue;
    chunks.push({ chunk_id: chunkId, text, text_clean: textClean, embedding });
  }
  return chunks;
}

function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const den = Math.sqrt(na) * Math.sqrt(nb);
  return den === 0 ? 0 : dot / den;
}

const STOPWORDS = new Set(["a", "o", "as", "os", "de", "da", "do", "das", "dos", "em", "para", "por", "com", "sem", "e", "ou", "que", "nao", "sim"]);

function keywords(text: string): string[] {
  const clean = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  return clean.split(" ").filter((t) => t && !STOPWORDS.has(t));
}

function keywordScore(qTokens: string[], cTokens: string[]): number {
  if (!qTokens.length || !cTokens.length) return 0;
  const setQ = new Set(qTokens);
  const setC = new Set(cTokens);
  let overlap = 0;
  setC.forEach((t) => { if (setQ.has(t)) overlap++; });
  return overlap;
}

export type DecisaoNesh = {
  decisao: string;
  motivacao: string;
  contexto_usado?: string;
  regras?: number[];
};

/**
 * Decisão KEEP/REPLACE. Se nesh_hibrida não existir ou der erro, usa só LLM com contexto NCM + produto.
 */
export async function decidirKeepReplace(
  ncmOriginal: string,
  descricaoNcmOriginal: string | null,
  ncmCorreto: string,
  descricaoNcmCorreto: string | null,
  descricaoProduto: string,
  ingredientesTexto: string,
  alergicosInfo: string
): Promise<DecisaoNesh> {
  const descOrig = descricaoNcmOriginal ?? getNcmDescription(ncmOriginal);
  const descCorr = descricaoNcmCorreto ?? getNcmDescription(ncmCorreto);
  const contexto = `NCM_original (${ncmOriginal}): ${descOrig}\nNCM_correto (${ncmCorreto}): ${descCorr}`;

  const client = getClient();
  let regrasTexto = "";
  const regrasIds: number[] = [];

  try {
    const chunks = loadVectors();
    if (chunks.length > 0) {
      const query = [descOrig, descCorr, descricaoProduto, ingredientesTexto, alergicosInfo].join(" ");
      const queryTokens = keywords(query);
      const queryEmbRes = await client.embeddings.create({ model: EMBED_MODEL, input: query });
      const queryEmb = queryEmbRes.data[0]?.embedding ?? [];

      const scored = chunks.map((ch) => {
        const kw = keywordScore(queryTokens, keywords(ch.text_clean));
        const vec = cosineSimilarity(queryEmb, ch.embedding);
        const vecNorm = (vec + 1) / 2;
        const maxKw = Math.max(...chunks.map((c) => keywordScore(queryTokens, keywords(c.text_clean))), 1);
        const score = 0.6 * vecNorm + 0.4 * (kw / maxKw);
        return { score, ch };
      });
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, TOP_K).map((x) => x.ch);
      regrasTexto = top.map((r) => `[Regra ${r.chunk_id}]\n${r.text}`).join("\n\n");
      top.forEach((r) => regrasIds.push(r.chunk_id));
    }
  } catch {
    // Sem NESH: só LLM com contexto
  }

  const userPrompt = `Contexto NCM:\n${contexto}\n\nProduto:\n- descricao_produto: ${descricaoProduto}\n- ingredientes_texto: ${ingredientesTexto}\n- alergicos_info: ${alergicosInfo}\n\n${regrasTexto ? `Regras relevantes (nesh):\n${regrasTexto}\n\n` : ""}Responda SOMENTE em JSON válido: { "decisao": "KEEP ou REPLACE", "motivacao": "explicação objetiva" }`;

  const res = await client.chat.completions.create({
    model: CHAT_MODEL,
    messages: [
      { role: "system", content: "Você é especialista em classificação NCM. Use o contexto. Decida REPLACE se o NCM_correto for mais adequado, KEEP se o NCM_original. Resposta só JSON." },
      { role: "user", content: userPrompt },
    ],
  });
  const content = (res.choices[0]?.message?.content ?? "").trim();
  let decisao = "KEEP";
  let motivacao = "";
  try {
    const data = JSON.parse(content) as { decisao?: string; motivacao?: string };
    decisao = (data.decisao ?? "").toUpperCase().trim() || "KEEP";
    motivacao = (data.motivacao ?? "").trim();
  } catch {
    if (content.toUpperCase().includes("REPLACE")) decisao = "REPLACE";
    motivacao = content;
  }
  if (decisao !== "KEEP" && decisao !== "REPLACE") decisao = "KEEP";

  return {
    decisao,
    motivacao,
    contexto_usado: contexto,
    regras: regrasIds.length ? regrasIds : undefined,
  };
}
