"use client";

import { useState } from "react";

type Resultado = {
  enriquecimento?: Record<string, unknown>;
  descricao_ncm_original?: string;
  descricao_ncm_correto?: string;
  decisao_ncm?: {
    decisao?: string;
    motivacao?: string;
    contexto_usado?: string;
    regras?: number[];
  };
  erro?: string;
};

type ResultadoLoteItem = {
  entrada?: Record<string, unknown>;
  resultado?: Resultado;
  erro?: string;
};

export default function Home() {
  const [nomeProduto, setNomeProduto] = useState("");
  const [ncmOriginal, setNcmOriginal] = useState("");
  const [ncmCorreto, setNcmCorreto] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregandoLote, setCarregandoLote] = useState(false);
  const [resultadoLote, setResultadoLote] = useState<ResultadoLoteItem[]>([]);
  const [erroLote, setErroLote] = useState<string | null>(null);
  const [arquivoCsv, setArquivoCsv] = useState<File | null>(null);
  const [usarGroundTruth, setUsarGroundTruth] = useState(false);
  const [metricas, setMetricas] = useState<{
    precisao_replace: number;
    recall_replace: number;
    acuracia_ncm_sugerido: number;
    total_avaliados: number;
  } | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setResultado(null);
    setCarregando(true);
    try {
      const resp = await fetch("/api/avaliar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nome_produto: nomeProduto,
          ncm_original: ncmOriginal,
          ncm_correto: ncmCorreto,
        }),
      });
      const data = (await resp.json()) as Resultado;
      if (!resp.ok) {
        throw new Error(data?.erro || "Erro ao processar.");
      }
      setResultado(data);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Erro desconhecido.");
    } finally {
      setCarregando(false);
    }
  }

  async function enviarCsv(file: File) {
    setErroLote(null);
    setResultadoLote([]);
    setMetricas(null);
    setCarregandoLote(true);
    try {
      const form = new FormData();
      form.append("arquivo", file);
      form.append("usar_ground_truth", usarGroundTruth ? "true" : "false");
      const resp = await fetch("/api/lote", {
        method: "POST",
        body: form,
      });
      const data = (await resp.json()) as {
        resultados?: Array<any>;
        erro?: string;
        metricas?: {
          precisao_replace: number;
          recall_replace: number;
          acuracia_ncm_sugerido: number;
          total_avaliados: number;
        };
      };
      if (!resp.ok) {
        throw new Error(data?.erro || "Erro ao processar CSV.");
      }
      setResultadoLote(data.resultados || []);
      setMetricas(data.metricas || null);
    } catch (err) {
      setErroLote(err instanceof Error ? err.message : "Erro desconhecido.");
    } finally {
      setCarregandoLote(false);
    }
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setArquivoCsv(file);
    }
  }

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      setArquivoCsv(file);
    }
  }

  function escapeCsv(valor: unknown) {
    const s = valor === undefined || valor === null ? "" : String(valor);
    if (s.includes('"') || s.includes(",") || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function baixarCsvResultados() {
    const header = [
      "nome_produto",
      "ncm_originial",
      "ncm_correto",
      "descricao_ncm_original",
      "descricao_ncm_correto",
      "ingredientes",
      "alergicos",
      "decisao",
      "motivacao",
    ];
    const rows = resultadoLote.map((item) => {
      const entrada = item.entrada || {};
      const res = item.resultado || {};
      const enr = res.enriquecimento || {};
      return [
        entrada["nome_produto"],
        entrada["ncm_original"],
        entrada["ncm_correto"],
        res.descricao_ncm_original,
        res.descricao_ncm_correto,
        (enr as any)["Ingredientes_Texto"],
        (enr as any)["Alergicos_Info"],
        res.decisao_ncm?.decisao,
        res.decisao_ncm?.motivacao,
      ].map(escapeCsv);
    });
    const content = [header, ...rows].map((r) => r.join(",")).join("\n");
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "resultado_ncm.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderValor(valor: unknown) {
    if (valor === null || valor === undefined || valor === "") {
      return "(não informado)";
    }
    if (typeof valor === "object") {
      return (
        <pre className="whitespace-pre-wrap break-words text-sm text-zinc-700">
          {JSON.stringify(valor, null, 2)}
        </pre>
      );
    }
    return String(valor);
  }

  const infinitoPequeno = (
    <span className="ml-2 inline-block text-xl font-semibold text-green-500">
      ∞
    </span>
  );

  return (
    <div className="min-h-screen bg-white">
      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-10">
        <header>
          <h1 className="text-2xl font-semibold text-black">
            Classificação NCM com busca NESH
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Preencha os dados do produto para obter enriquecimento, descrições
            NCM e decisão KEEP/REPLACE com motivação.
          </p>
        </header>

        <form
          onSubmit={enviar}
          className="rounded-lg border border-zinc-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
              Nome do produto
              <input
                className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-black outline-none focus:ring-2 focus:ring-green-400/40"
                value={nomeProduto}
                onChange={(e) => setNomeProduto(e.target.value)}
                placeholder="Ex.: CHOCOLATE ARCOR ROCKLETS BRANCO 80G"
                required
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
                NCM original
                <input
                  className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-black outline-none focus:ring-2 focus:ring-green-400/40"
                  value={ncmOriginal}
                  onChange={(e) => setNcmOriginal(e.target.value)}
                  placeholder="Ex.: 18063210"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm font-medium text-zinc-700">
                NCM correto
                <input
                  className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-black outline-none focus:ring-2 focus:ring-green-400/40"
                  value={ncmCorreto}
                  onChange={(e) => setNcmCorreto(e.target.value)}
                  placeholder="Ex.: 17049010"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={carregando}
            className="mt-4 rounded-md bg-green-400 px-4 py-2 text-sm font-semibold text-black hover:bg-green-300 disabled:opacity-60"
          >
            {carregando ? (
              <>
                Processando...
                {infinitoPequeno}
              </>
            ) : (
              "Processar"
            )}
          </button>
          {carregando && (
            <div className="mt-4 flex items-center justify-center">
              <InfinityLoader />
            </div>
          )}
        </form>

        <section className="rounded-lg border border-zinc-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-black">Processar CSV</h2>
          <p className="mt-1 text-sm text-zinc-600">
            Envie um CSV com colunas: <b>nome_produto</b>, <b>ncm_original</b>,{" "}
            <b>ncm_correto</b>.
          </p>
          {!carregandoLote ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              className="mt-4 flex flex-col items-center justify-center rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-4 py-8 text-sm text-zinc-600"
            >
              Arraste e solte o arquivo aqui
              <span className="mt-2 text-xs text-zinc-500">ou</span>
              <label className="mt-2 cursor-pointer rounded-md bg-green-400 px-3 py-2 text-xs font-semibold text-black hover:bg-green-300">
                Selecionar CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={onFileChange}
                  className="hidden"
                />
              </label>
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center justify-center">
              <p className="text-sm text-zinc-600">Processando lote...</p>
              <div className="mt-2">
                <InfinityLoader />
              </div>
            </div>
          )}
          {!carregandoLote && (
            <div className="mt-4 flex flex-col gap-3 text-sm text-zinc-700">
              <div className="flex items-center gap-3">
                <button
                  onClick={() => arquivoCsv && enviarCsv(arquivoCsv)}
                  disabled={!arquivoCsv}
                  className="rounded-md bg-green-400 px-3 py-2 text-xs font-semibold text-black hover:bg-green-300 disabled:opacity-50"
                >
                  Iniciar processamento
                </button>
                {arquivoCsv && (
                  <span className="text-xs text-zinc-500">
                    Arquivo: {arquivoCsv.name}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setUsarGroundTruth((v) => !v)}
                className={`w-fit rounded-md border px-3 py-1.5 text-xs font-semibold ${
                  usarGroundTruth
                    ? "border-green-400 bg-green-400 text-black"
                    : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                Teste ground truth {usarGroundTruth ? "ON" : "OFF"}
              </button>
            </div>
          )}
          {erroLote && (
            <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {erroLote}
            </div>
          )}
        </section>

        {erro && (
          <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {erro}
          </div>
        )}

        {resultado && (
          <section className="flex flex-col gap-4">
            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-black">
                Enriquecimento
              </h2>
              <div className="mt-3 space-y-2 text-sm text-zinc-700">
                {Object.entries(resultado.enriquecimento || {}).map(
                  ([k, v]) => (
                    <div key={k}>
                      <span className="font-medium">{k}:</span>{" "}
                      {renderValor(v)}
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-black">
                Descrições NCM
              </h2>
              <div className="mt-3 space-y-2 text-sm text-zinc-700">
                <div>
                  <span className="font-medium">NCM original:</span>{" "}
                  {renderValor(resultado.descricao_ncm_original)}
                </div>
                <div>
                  <span className="font-medium">NCM correto:</span>{" "}
                  {renderValor(resultado.descricao_ncm_correto)}
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-black">
                Decisão
              </h2>
              <div className="mt-3 space-y-2 text-sm text-zinc-700">
                <div>
                  <span className="font-medium">Decisão:</span>{" "}
                  {renderValor(resultado.decisao_ncm?.decisao)}
                </div>
                <div>
                  <span className="font-medium">Motivação:</span>{" "}
                  {renderValor(resultado.decisao_ncm?.motivacao)}
                </div>
              </div>
            </div>
          </section>
        )}

        {resultadoLote.length > 0 && (
          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-black">
              Resultados do CSV
            </h2>
            <div className="rounded-lg border border-zinc-200 bg-white p-5">
              <div className="overflow-auto">
                <table className="w-full text-left text-sm text-zinc-700">
                  <thead className="text-xs uppercase text-zinc-500">
                    <tr>
                      <th className="px-2 py-2">nome_produto</th>
                      <th className="px-2 py-2">ncm_original</th>
                      <th className="px-2 py-2">ncm_correto</th>
                      <th className="px-2 py-2">decisão</th>
                      <th className="px-2 py-2">motivação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resultadoLote.map((item, idx) => (
                      <tr key={idx} className="border-t border-zinc-200">
                        <td className="px-2 py-2">
                          {renderValor(item.entrada?.nome_produto)}
                        </td>
                        <td className="px-2 py-2">
                          {renderValor(item.entrada?.ncm_original)}
                        </td>
                        <td className="px-2 py-2">
                          {renderValor(item.entrada?.ncm_correto)}
                        </td>
                        <td className="px-2 py-2">
                          {item.erro
                            ? "ERRO"
                            : renderValor(item.resultado?.decisao_ncm?.decisao)}
                        </td>
                        <td className="px-2 py-2">
                          {item.erro
                            ? renderValor(item.erro)
                            : renderValor(
                                item.resultado?.decisao_ncm?.motivacao
                              )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button
                onClick={baixarCsvResultados}
                className="mt-4 rounded-md bg-green-400 px-4 py-2 text-xs font-semibold text-black hover:bg-green-300"
              >
                Baixar CSV com resultados
              </button>
            </div>
            {metricas && (
              <div className="rounded-lg border border-zinc-200 bg-white p-5 text-sm text-zinc-700">
                <h3 className="text-base font-semibold text-black">
                  Métricas (ground truth)
                </h3>
                <div className="mt-3 space-y-1">
                  <div>
                    Precisão (REPLACE):{" "}
                    {(metricas.precisao_replace * 100).toFixed(2)}%
                  </div>
                  <div>
                    Recall (REPLACE):{" "}
                    {(metricas.recall_replace * 100).toFixed(2)}%
                  </div>
                  <div>
                    Acurácia (ncm_sugerido):{" "}
                    {(metricas.acuracia_ncm_sugerido * 100).toFixed(2)}%
                  </div>
                  <div>Total avaliados: {metricas.total_avaliados}</div>
                </div>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

function InfinityLoader() {
  return (
    <svg
      className="h-20 w-44"
      viewBox="0 0 220 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Processando"
    >
      <defs>
        <linearGradient id="inf-grad" x1="0" y1="0" x2="220" y2="0">
          <stop offset="0%" stopColor="#111111" />
          <stop offset="35%" stopColor="#16a34a" />
          <stop offset="70%" stopColor="#6ee7b7" />
          <stop offset="100%" stopColor="#111111" />
        </linearGradient>
      </defs>
      <path
        className="infinity-path"
        d="M20 50 C 20 20, 70 20, 110 50 C 150 80, 200 80, 200 50 C 200 20, 150 20, 110 50 C 70 80, 20 80, 20 50"
        stroke="url(#inf-grad)"
        strokeWidth="10"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
