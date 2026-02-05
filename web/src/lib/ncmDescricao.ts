import fs from "fs";
import { parse } from "csv-parse/sync";
import { getTabelaNcmPath } from "./dataPath";

let lookup: Record<string, string> | null = null;

function normalizeNcmCode(value: unknown): string {
  if (value == null || (typeof value === "number" && Number.isNaN(value)))
    return "";
  let s = typeof value === "number" ? String(Math.floor(value)) : String(value);
  s = s.replace(/[\s.]/g, "").trim();
  if (!s || !/^\d+$/.test(s)) return "";
  return s.slice(0, 8).padStart(8, "0");
}

function normalizeCsvCode(code: unknown): string {
  if (code == null || (typeof code === "number" && Number.isNaN(code)))
    return "";
  let s = String(code).trim().replace(/[\s.]/g, "");
  if (!s || !/^\d+$/.test(s)) return "";
  return s.slice(0, 8).padEnd(8, "0");
}

function loadLookup(): Record<string, string> {
  if (lookup) return lookup;
  const csvPath = getTabelaNcmPath();
  if (!fs.existsSync(csvPath)) {
    lookup = {};
    return lookup;
  }
  const raw = fs.readFileSync(csvPath, "utf-8");
  const lines = raw.split(/\r?\n/);
  let headerLine = 0;
  for (let i = 0; i < Math.min(15, lines.length); i++) {
    const l = lines[i].toLowerCase();
    if (l.includes("código") || l.includes("codigo")) {
      headerLine = i;
      break;
    }
  }
  const slice = lines.slice(headerLine).join("\n");
  const table = parse(slice, { skip_empty_lines: true, relax_column_count: true, trim: true }) as string[][];
  if (!table.length) {
    lookup = {};
    return lookup;
  }
  const header = table[0].map((h) => String(h).toLowerCase());
  const codCol = header.findIndex((h) => /código|codigo|code/.test(h));
  const descCol = header.findIndex((h) => /descrição|descricao|desc/.test(h));
  const c = codCol >= 0 ? codCol : 0;
  const d = descCol >= 0 ? descCol : 1;
  lookup = {};
  for (let i = 1; i < table.length; i++) {
    const row = table[i];
    const cod = row?.[c];
    const desc = row?.[d];
    if (cod == null) continue;
    const norm = normalizeCsvCode(cod);
    if (!norm) continue;
    lookup[norm] = desc != null ? String(desc).trim() : "";
  }
  return lookup;
}

/**
 * Retorna a descrição do NCM com hierarquia (Capítulo, Posição, etc.) separada por " / ".
 */
export function getNcmDescription(ncmCode: string | number): string {
  const map = loadLookup();
  const ncm = normalizeNcmCode(ncmCode);
  if (!ncm || ncm.length !== 8) return "NCM não encontrado";
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const len of [2, 4, 6, 8]) {
    const key = ncm.slice(0, len).padEnd(8, "0");
    const desc = (map[key] ?? "").trim();
    if (desc && !seen.has(desc)) {
      parts.push(desc);
      seen.add(desc);
    }
  }
  return parts.length ? parts.join(" / ") : "NCM não encontrado";
}
