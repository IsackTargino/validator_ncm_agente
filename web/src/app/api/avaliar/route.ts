import { NextResponse } from "next/server";
import { runPythonBackend } from "../pythonBackend";

type Entrada = {
  nome_produto?: string;
  ncm_original?: string;
  ncm_correto?: string;
};

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Entrada;
    const output = await runPythonBackend(body);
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
