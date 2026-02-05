import { pesquisarDetalhesProduto } from "./enriquecimento";
import { getNcmDescription } from "./ncmDescricao";
import { decidirKeepReplace } from "./buscaNesh";

export type ProcessarEntrada = {
  nome_produto: string;
  ncm_original: string;
  ncm_correto: string;
};

export type ProcessarResultado = {
  enriquecimento: Record<string, unknown>;
  descricao_ncm_original: string;
  descricao_ncm_correto: string;
  decisao_ncm: { decisao: string; motivacao: string; contexto_usado?: string; regras?: number[] };
};

export async function processarProduto(entrada: ProcessarEntrada): Promise<ProcessarResultado> {
  const { nome_produto, ncm_original, ncm_correto } = entrada;

  const resultadoEnriquecimento = await pesquisarDetalhesProduto(nome_produto);

  const descricaoNcmOriginal = getNcmDescription(ncm_original);
  const descricaoNcmCorreto = getNcmDescription(ncm_correto);

  const descricaoProduto =
    (resultadoEnriquecimento.Descricao ?? resultadoEnriquecimento.Nome_Oficial ?? nome_produto) as string;
  const ingredientesTexto = (resultadoEnriquecimento.Ingredientes_Texto ?? "") as string;
  const alergicosInfo = (resultadoEnriquecimento.Alergicos_Info ?? "") as string;

  const resultadoDecisao = await decidirKeepReplace(
    ncm_original,
    descricaoNcmOriginal,
    ncm_correto,
    descricaoNcmCorreto,
    descricaoProduto,
    ingredientesTexto,
    alergicosInfo
  );

  return {
    enriquecimento: resultadoEnriquecimento as unknown as Record<string, unknown>,
    descricao_ncm_original: descricaoNcmOriginal,
    descricao_ncm_correto: descricaoNcmCorreto,
    decisao_ncm: resultadoDecisao,
  };
}
