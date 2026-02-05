/**
 * Chama o backend Python: por HTTP (quando API_URL está definida, ex. em deploy)
 * ou por spawn local (desenvolvimento).
 */
import { spawn } from "child_process";
import path from "path";

const API_URL = process.env.API_URL?.replace(/\/$/, ""); // remove trailing slash

export type Entrada = {
  nome_produto?: string;
  ncm_original?: string;
  ncm_correto?: string;
};

/** Chamada por HTTP ao backend Python (produção). */
async function callViaHttp(body: object): Promise<string> {
  const url = `${API_URL}/avaliar`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(text || `API retornou ${res.status}`);
  }
  return text;
}

const PYTHON_CANDIDATES = ["python", "py", "python3"];

/** Chamada por spawn ao Python local (desenvolvimento). */
function callViaSpawnWith(
  body: object,
  pythonBin: string
): Promise<string> {
  return new Promise((resolve, reject) => {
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
    child.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") {
        reject(new Error(`ENOENT:${pythonBin}`));
      } else {
        reject(err);
      }
    });
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr || `Python saiu com código ${code}.`));
        return;
      }
      resolve(stdout.trim());
    });

    child.stdin.write(JSON.stringify(body));
    child.stdin.end();
  });
}

/** Tenta spawn com vários binários (python, py, python3) até um funcionar. */
async function callViaSpawn(body: object): Promise<string> {
  const explicit = process.env.PYTHON_BIN;
  const toTry = explicit ? [explicit] : PYTHON_CANDIDATES;

  for (const bin of toTry) {
    try {
      return await callViaSpawnWith(body, bin);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.startsWith("ENOENT:")) continue;
      throw err;
    }
  }

  throw new Error(
    "Python não encontrado. Local: defina PYTHON_BIN (ex.: py ou caminho do python). Produção (Vercel etc.): defina API_URL com a URL da API Python (Railway, Render)."
  );
}

/**
 * Envia o payload para o backend Python (avaliar um item ou lote).
 * Em produção use API_URL; localmente usa spawn (python, py ou python3).
 */
export async function runPythonBackend(body: object): Promise<string> {
  if (API_URL) {
    return callViaHttp(body);
  }
  return callViaSpawn(body);
}
