import { NextResponse } from "next/server";
import path from "path";
import { spawn } from "child_process";

type Entrada = {
  nome_produto?: string;
  ncm_original?: string;
  ncm_correto?: string;
};

function runPython(input: Entrada): Promise<string> {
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

    child.stdin.write(JSON.stringify(input));
    child.stdin.end();
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Entrada;
    const output = await runPython(body);
    let json;
    try {
      json = JSON.parse(output);
    } catch {
      json = { erro: "Resposta inválida do Python.", raw: output };
    }
    if (json?.erro) {
      return NextResponse.json(json, { status: 400 });
    }
    return NextResponse.json(json);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Erro interno ao processar.";
    return NextResponse.json({ erro: msg }, { status: 500 });
  }
}
