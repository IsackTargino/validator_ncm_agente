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

/** Chamada por spawn ao Python local (desenvolvimento). */
function callViaSpawn(body: object): Promise<string> {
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
    child.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") {
        reject(
          new Error(
            "Python não encontrado neste ambiente. Em produção, configure a variável API_URL apontando para a API Python (ex.: Railway, Render)."
          )
        );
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

/**
 * Envia o payload para o backend Python (avaliar um item ou lote).
 * Em produção use API_URL; localmente usa spawn.
 */
export async function runPythonBackend(body: object): Promise<string> {
  if (API_URL) {
    return callViaHttp(body);
  }
  return callViaSpawn(body);
}
