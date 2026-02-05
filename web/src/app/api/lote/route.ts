import { NextResponse } from "next/server";
import path from "path";
import { spawn } from "child_process";

type Entrada = {
  nome_produto?: string;
  ncm_original?: string;
  ncm_correto?: string;
};

type LoteResposta = {
  resultados?: Array<{
    entrada?: Entrada;
    resultado?: unknown;
    erro?: string;
  }>;
  metricas?: {
    precisao_replace: number;
    recall_replace: number;
    acuracia_ncm_sugerido: number;
    total_avaliados: number;
  };
  erro?: string;
};

function parseCsv(text: string): Entrada[] {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim() !== "");
  if (lines.length === 0) return [];

  const rows = lines.map(parseCsvLine);
  const header = rows[0].map((h) => h.trim());
  const idxNome = header.indexOf("nome_produto");
  const idxOrig = header.indexOf("ncm_original");
  const idxCorr = header.indexOf("ncm_correto");

  if (idxNome === -1 || idxOrig === -1 || idxCorr === -1) {
    throw new Error(
      "CSV precisa ter colunas: nome_produto, ncm_original, ncm_correto."
    );
  }

  const itens: Entrada[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    itens.push({
      nome_produto: r[idxNome] || "",
      ncm_original: r[idxOrig] || "",
      ncm_correto: r[idxCorr] || "",
    });
  }
  return itens;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"' && line[i + 1] === '"') {
      current += '"';
      i += 1;
      continue;
    }
    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  out.push(current);
  return out.map((v) => v.trim());
}

function runPythonBatch(itens: Entrada[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const pythonBin = process.env.PYTHON_BIN || "python";
    const scriptPath = path.resolve(process.cwd(), "..", "api_main.py");
    const cwd = path.resolve(process.cwd(), "..");

    const child = spawn(pythonBin, [scriptPath], { cwd });
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      stdout += data.toString();
    });
    child.stderr.on("data", (data) => {
      stderr += data.toString();
    });
    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python saiu com código ${code}.`));
        return;
      }
      resolve(stdout.trim());
    });

    child.stdin.write(JSON.stringify({ itens }));
    child.stdin.end();
  });
}

function normalizeKey(value: string) {
  return value.trim().toLowerCase();
}

function loadGroundTruth(): Array<{
  nome_produto: string;
  ncm_original: string;
  ncm_correto: string;
  decisao: string;
}> {
  const fs = require("fs") as typeof import("fs");
  const gtPath = path.resolve(process.cwd(), "..", "ground_truth.csv");
  if (!fs.existsSync(gtPath)) return [];
  const text = fs.readFileSync(gtPath, "utf-8");
  const linhas = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l: string) => l.trim() !== "");
  if (linhas.length === 0) return [];
  const rows = linhas.map(parseCsvLine);
  const header = rows[0].map((h) => h.trim());
  const idxNome = header.indexOf("nome_produto");
  const idxOrig = header.indexOf("ncm_original");
  const idxCorr = header.indexOf("ncm_correto");
  const idxDec = header.indexOf("decisao");
  if (idxNome === -1 || idxOrig === -1 || idxCorr === -1 || idxDec === -1) {
    return [];
  }
  const out = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    out.push({
      nome_produto: r[idxNome] || "",
      ncm_original: r[idxOrig] || "",
      ncm_correto: r[idxCorr] || "",
      decisao: r[idxDec] || "",
    });
  }
  return out;
}

function calcularMetricas(
  resultados: Array<{ entrada?: Entrada; resultado?: any; erro?: string }>
) {
  const gt = loadGroundTruth();
  if (gt.length === 0) return null;

  const gtMap = new Map<string, Array<typeof gt[number]>>();
  for (const row of gt) {
    const key = normalizeKey(row.nome_produto);
    const arr = gtMap.get(key) || [];
    arr.push(row);
    gtMap.set(key, arr);
  }

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let replaceTotal = 0;
  let replaceAcertosNcm = 0;
  let totalAvaliados = 0;

  for (const item of resultados) {
    if (item.erro || !item.entrada || !item.resultado) continue;
    const nome = normalizeKey(String(item.entrada.nome_produto || ""));
    const candidatos = gtMap.get(nome);
    if (!candidatos || candidatos.length === 0) continue;

    const entradaOrig = String(item.entrada.ncm_original || "");
    const entradaCorr = String(item.entrada.ncm_correto || "");
    let gtRow =
      candidatos.find(
        (r) =>
          r.ncm_original === entradaOrig && r.ncm_correto === entradaCorr
      ) || candidatos[0];

    const gtDec = String(gtRow.decisao || "").toUpperCase();
    const predDec = String(item.resultado?.decisao_ncm?.decisao || "").toUpperCase();
    if (!gtDec || !predDec) continue;

    totalAvaliados += 1;
    if (predDec === "REPLACE") {
      replaceTotal += 1;
      if (gtRow.ncm_correto === entradaCorr) {
        replaceAcertosNcm += 1;
      }
    }

    if (predDec === "REPLACE" && gtDec === "REPLACE") tp += 1;
    if (predDec === "REPLACE" && gtDec !== "REPLACE") fp += 1;
    if (predDec !== "REPLACE" && gtDec === "REPLACE") fn += 1;
  }

  const precisao = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const acuracia =
    replaceTotal > 0 ? replaceAcertosNcm / replaceTotal : 0;

  return {
    precisao_replace: precisao,
    recall_replace: recall,
    acuracia_ncm_sugerido: acuracia,
    total_avaliados: totalAvaliados,
  };
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("arquivo");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { erro: "Arquivo CSV não enviado." },
        { status: 400 }
      );
    }

    const text = await file.text();
    const itens = parseCsv(text);
    if (itens.length === 0) {
      return NextResponse.json(
        { erro: "CSV vazio ou sem linhas de dados." },
        { status: 400 }
      );
    }

    const usarGroundTruth = form.get("usar_ground_truth") === "true";
    const output = await runPythonBatch(itens);
    let json: LoteResposta;
    try {
      json = JSON.parse(output) as LoteResposta;
    } catch {
      json = { erro: "Resposta inválida do Python." };
    }
    if (json?.erro) {
      return NextResponse.json(json, { status: 400 });
    }
    if (usarGroundTruth && json.resultados) {
      const metricas = calcularMetricas(json.resultados);
      if (metricas) {
        json.metricas = metricas;
      }
    }
    return NextResponse.json(json);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro interno ao processar.";
    return NextResponse.json({ erro: msg }, { status: 500 });
  }
}
