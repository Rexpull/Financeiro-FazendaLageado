export interface ParcelaDetalhadaDTO {
    id: number;
    numParcela: number;
    valor: number;
    dt_vencimento: string;
    dt_liquidacao?: string | null;
    status: 'Aberto' | 'Vencido' | 'Liquidado';
}

export interface FinanciamentoDetalhadoDTO {
    id: number;
    numeroContrato: string;
    valorTotal: number;
    credor: string;
    /** Borrower (Financiamento.responsavel), e.g. "GJN" */
    tomador?: string;
    /** Contract date (YYYY-MM-DD), shown in "Créditos novos" */
    dataContrato?: string | null;
    /** Bank accounts where the contract's credits came in (linked bank lines), shown in "Créditos novos" */
    contas?: string[];
    /** "Créditos novos": what decides the value that counts (utils/financiamentoNovo.valorNovoNoFluxo) */
    modalidade?: string | null;
    idFinanciamentoOrigem?: number | null;
    /** Renegotiation: valor do crédito novo liberado em conta */
    valorLiberado?: number | null;
    parcelas: ParcelaDetalhadaDTO[];
} 