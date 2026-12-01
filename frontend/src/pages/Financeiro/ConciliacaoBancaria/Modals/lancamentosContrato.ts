import type { MovimentoBancario } from '../../../../../../backend/src/models/MovimentoBancario';

/**
 * Several bank lines on one financing contract (asked by the client on 30/11/2026): from the line being classified,
 * the user adds the other credits or debits of the same contract, and one parcela can be paid by several debits.
 */

const centavos = (v: number) => Math.round(Math.abs(Number(v) || 0) * 100);

/** Lines that go with the contract: the line itself first, then the ones added, never twice. */
export function juntarLancamentos(principal: MovimentoBancario, outros: MovimentoBancario[]): MovimentoBancario[] {
	const vistos = new Set<number>([principal.id]);
	const lista = [principal];
	for (const m of outros) {
		if (m?.id == null || vistos.has(m.id)) continue;
		vistos.add(m.id);
		lista.push(m);
	}
	return lista;
}

export const debitosDe = (lancamentos: MovimentoBancario[]) => lancamentos.filter((m) => m.tipoMovimento === 'D');

/** Sum of the debits, positive and exact to the cent. */
export const somaDebitos = (debitos: MovimentoBancario[]) => debitos.reduce((s, m) => s + centavos(m.valor), 0) / 100;

/** Payments sent to the server: each debit pays its own value. */
export const pagamentosDosDebitos = (debitos: MovimentoBancario[]) =>
	debitos.map((m) => ({ valor: centavos(m.valor) / 100, idMovimentoBancario: m.id }));

const isoDia = (d: Date) => d.toISOString().slice(0, 10);

/** Search window for the other lines: 60 days before and after the line being classified. */
export function janelaDeBusca(dtMovimento: string | undefined | null, dias = 60): { inicio: string; fim: string } {
	const base = /^\d{4}-\d{2}-\d{2}/.test(String(dtMovimento ?? '')) ? new Date(`${String(dtMovimento).slice(0, 10)}T12:00:00Z`) : new Date();
	const inicio = new Date(base.getTime() - dias * 86400000);
	const fim = new Date(base.getTime() + dias * 86400000);
	return { inicio: isoDia(inicio), fim: isoDia(fim) };
}

/** What a found line is today, so the user sees what changes when it is added to the contract. */
export function situacaoDoLancamento(
	m: Pick<MovimentoBancario, 'modalidadeMovimento' | 'idFinanciamento' | 'idPlanoContas' | 'idCentroCustos' | 'resultadoList'>,
	idContrato: number | null | undefined,
	nomeContrato: (id: number) => string | undefined,
): { texto: string; tipo: 'neste' | 'outro' | 'classificado' | 'pendente' } {
	if (m.modalidadeMovimento === 'financiamento' && m.idFinanciamento) {
		if (idContrato != null && Number(m.idFinanciamento) === Number(idContrato)) return { texto: 'Já está neste contrato', tipo: 'neste' };
		return { texto: `Financiamento: ${nomeContrato(Number(m.idFinanciamento)) ?? `contrato ${m.idFinanciamento}`}`, tipo: 'outro' };
	}
	if (m.modalidadeMovimento === 'transferencia') return { texto: 'Movimentação sem efeito', tipo: 'classificado' };
	const temPlano = m.idPlanoContas != null || (m.resultadoList?.length ?? 0) > 0;
	if (temPlano) return { texto: 'Receita/Despesa', tipo: 'classificado' };
	return { texto: 'Pendente', tipo: 'pendente' };
}
