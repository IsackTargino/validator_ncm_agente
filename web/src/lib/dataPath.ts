import path from "path";

/** Diretório dos dados (tabela NCM, nesh). Em dev: web/public/data; em deploy: public/data */
export function getDataDir(): string {
  return path.join(process.cwd(), "public", "data");
}

export function getTabelaNcmPath(): string {
  return path.join(getDataDir(), "tabela_ncm.csv");
}

export function getNeshHibridaPath(): string {
  return path.join(getDataDir(), "nesh_hibrida.csv");
}
