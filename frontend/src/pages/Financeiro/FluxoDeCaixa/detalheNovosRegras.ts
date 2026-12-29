// "Novos" detail of the Fluxo split by account, like the "Pagos" detail (client, 23/12/2026).
import type { FinanciamentoDetalhadoDTO } from '../../../../../backend/src/models/FinanciamentoDetalhadoDTO';
import { ehRenegociacao, valorNovoNoFluxo } from '../../../../../backend/src/utils/financiamentoNovo';

export const SEM_CONTA = 'Sem conta vinculada';

/**
 * Account tab of a contract: the account of the cheque especial or where its credit came in (first one, A→Z, when
 * there are several); none linked in the conciliação → "Sem conta vinculada" (last tab).
 */
export const contaDoNovo = (f: Pick<FinanciamentoDetalhadoDTO, 'contas'>) => f.contas?.[0] || SEM_CONTA;

/** Account tabs in order, "Sem conta vinculada" last. */
export function abasDeConta(financiamentos: Array<Pick<FinanciamentoDetalhadoDTO, 'contas'>>): string[] {
	const contas = [...new Set(financiamentos.map(contaDoNovo))];
	return contas.filter((c) => c !== SEM_CONTA).sort((a, b) => a.localeCompare(b, 'pt-BR')).concat(contas.includes(SEM_CONTA) ? [SEM_CONTA] : []);
}

/** Value the contract counts as "novo": valor do contrato, or for a renegotiation its valor liberado em conta. */
export const valorDoNovo = (f: FinanciamentoDetalhadoDTO) =>
	valorNovoNoFluxo(
		{ valor: f.valorTotal, modalidade: f.modalidade, idFinanciamentoOrigem: f.idFinanciamentoOrigem, valorLiberado: f.valorLiberado },
		f.parcelas,
	);

export const novoDeRenegociacao = (f: Pick<FinanciamentoDetalhadoDTO, 'modalidade' | 'idFinanciamentoOrigem'>) =>
	ehRenegociacao({ modalidade: f.modalidade, idFinanciamentoOrigem: f.idFinanciamentoOrigem });

/** Sum in cents, back in reais. */
export const somarNovos = (lista: FinanciamentoDetalhadoDTO[]) => lista.reduce((s, f) => s + Math.round(valorDoNovo(f) * 100), 0) / 100;
