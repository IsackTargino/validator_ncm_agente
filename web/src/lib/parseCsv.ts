/**
 * Parser CSV mínimo (sem dependência externa) para tabela NCM e NESH.
 * Suporta campos entre aspas e vírgulas dentro de aspas.
 */

/** Quebra uma linha CSV em campos (respeitando aspas). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

/** Parse de CSV como array de linhas (cada linha = array de campos). Para NCM. */
export function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  return lines.map(parseCsvLine);
}

/**
 * Parse de CSV com cabeçalho; retorna array de objetos.
 * Usado para nesh_hibrida (chunk_id, text, text_clean, embedding).
 * Campos podem conter quebras de linha dentro de aspas.
 */
export function parseCsvWithHeader(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let i = 0;
  while (i < text.length) {
    let line = "";
    let inQuotes = false;
    while (i < text.length) {
      const ch = text[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
        line += ch;
        i++;
        continue;
      }
      if (ch === "\n" || ch === "\r") {
        const next = text[i + 1] === "\n" || text[i + 1] === "\r" ? i + 2 : i + 1;
        if (!inQuotes) {
          i = next;
          break;
        }
        line += ch;
        i++;
        continue;
      }
      line += ch;
      i++;
    }
    if (line.trim()) rows.push(parseCsvLine(line));
  }
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const result: Record<string, string>[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row: Record<string, string> = {};
    for (let c = 0; c < header.length; c++) {
      row[header[c]] = rows[r][c] ?? "";
    }
    result.push(row);
  }
  return result;
}
