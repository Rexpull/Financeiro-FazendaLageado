/**
 * New view of the Fluxo de Caixa (client's drawing, 30/11 and 02/12/2026): month by month,
 *   saldo inicial → OPERACIONAL (receitas − custeio) → INVESTIMENTOS → FINANCIAMENTOS → saldo final disponível.
 * Rules given by the client:
 * - the margins are over the month's revenue: operacional and após investimentos (the financing block has no margin,
 *   client's video 11/12/2026);
 * - saldo de financiamentos = pagos − novos, on its own (positive = paid more than contracted, i.e. needed less money
 *   from third parties); the saldo final still takes the whole line: saldo após investimentos − (pagos − novos);
 * - financiamentos pagos = what actually left the bank (debits classified as financiamento); novos = the new
 *   contracts at the value expected at maturity (their parcelas, "Créditos novos");
 * - saldo inicial of a month = saldo final of the previous one; it can be informed (edited) for any month and is
 *   only informative: it is not revenue and does not enter the margins;
 * - the yearly row uses only the saldo inicial of its first month.
 * Shared by the worker (saldos) and the screen, so both always agree.
 */

/** Same início do controle as the Fluxo/Dashboard (frontend fluxoMensalRegras.INICIO_FLUXO): Oct/2026. */
export const INICIO_FLUXO_SALDO = { ano: 2026, mes: 10 };

const CUSTEIO = '1000';
const INVESTIMENTO = '2000';

/** Month of the Fluxo as the worker builds it (centros), only the parts this view reads. */
export type MesFluxoResumo = {
	receitas?: Record<string, unknown>;
	despesas?: Record<string, { filhos?: Record<string, number> } | undefined>;
	financiamentos?: {
		contratados?: Record<string, { valor: number }>;
		/** debits classified as financiamento in the selected accounts (cash paid) */
		pagosBanco?: number;
	};
};

export type ResumoMesFluxo = {
	receitas: number;
	custeio: number;
	saldoOperacional: number;
	margemOperacional: number | null;
	investimentos: number;
	saldoAposInvestimentos: number;
	margemInvestimentos: number | null;
	pagos: number;
	novos: number;
	/** pagos − novos: positive when the month paid more financing than it contracted */
	saldoFinanciamentos: number;
	/** saldo após investimentos − saldo de financiamentos = geração (or consumo) de caixa do mês */
	geracao: number;
};

const c = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : 0);
const somaNumeros = (o: Record<string, unknown> | undefined) => Object.values(o ?? {}).reduce((a: number, v) => a + c(v), 0);
const somaValores = (o: Record<string, { valor: number }> | undefined) => Object.values(o ?? {}).reduce((a: number, v) => a + c(v?.valor), 0);
const margem = (saldo: number, receitas: number) => (receitas > 0 ? saldo / receitas : null);

/** One month (or the sum of months) in the client's three blocks; money exact to the cent. */
export function resumoMesFluxo(m: MesFluxoResumo | Record<string, never>): ResumoMesFluxo {
	const mes = m as MesFluxoResumo;
	const receitas = somaNumeros(mes.receitas);
	const custeio = somaNumeros(mes.despesas?.[CUSTEIO]?.filhos);
	const investimentos = somaNumeros(mes.despesas?.[INVESTIMENTO]?.filhos);
	const pagos = c(mes.financiamentos?.pagosBanco);
	const novos = somaValores(mes.financiamentos?.contratados);
	return montar(receitas, custeio, investimentos, pagos, novos);
}

function montar(receitas: number, custeio: number, investimentos: number, pagos: number, novos: number): ResumoMesFluxo {
	const saldoOperacional = receitas - custeio;
	const saldoAposInvestimentos = saldoOperacional - investimentos;
	const saldoFinanciamentos = pagos - novos;
	const geracao = saldoAposInvestimentos - saldoFinanciamentos;
	return {
		receitas: receitas / 100,
		custeio: custeio / 100,
		saldoOperacional: saldoOperacional / 100,
		margemOperacional: margem(saldoOperacional, receitas),
		investimentos: investimentos / 100,
		saldoAposInvestimentos: saldoAposInvestimentos / 100,
		margemInvestimentos: margem(saldoAposInvestimentos, receitas),
		pagos: pagos / 100,
		novos: novos / 100,
		saldoFinanciamentos: saldoFinanciamentos / 100,
		geracao: geracao / 100,
	};
}

/** Sum of several months (the yearly row), margins recomputed over the summed revenue. */
export function somarResumos(resumos: ResumoMesFluxo[]): ResumoMesFluxo {
	const s = (k: keyof ResumoMesFluxo) => resumos.reduce((a, r) => a + c(r[k] as number), 0);
	return montar(s('receitas'), s('custeio'), s('investimentos'), s('pagos'), s('novos'));
}

export const chaveMes = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`;

export type SaldoMes = {
	/** 'YYYY-MM' */
	mes: string;
	saldoInicial: number | null;
	saldoFinal: number | null;
	/** the saldo inicial was typed by the user for this month (not carried from the previous month) */
	informado: boolean;
};

/**
 * Saldos of the months of `ano`, walking from the início do controle: each month starts with the value informed for
 * it or, without one, with the previous month's saldo final; saldo final = inicial + geração. Before any value is
 * informed there is no saldo (null). `geracao` maps 'YYYY-MM' → geração of every month from the início to Dec/ano.
 */
export function saldosDoAno(ano: number, geracao: Record<string, number>, informados: Record<string, number>): SaldoMes[] {
	const out: SaldoMes[] = [];
	let anterior: number | null = null; // cents
	for (let a = INICIO_FLUXO_SALDO.ano; a <= ano; a++) {
		for (let m = 1; m <= 12; m++) {
			const key = chaveMes(a, m);
			const antesDoInicio = a * 12 + m < INICIO_FLUXO_SALDO.ano * 12 + INICIO_FLUXO_SALDO.mes;
			if (antesDoInicio) {
				if (a === ano) out.push({ mes: key, saldoInicial: null, saldoFinal: null, informado: false });
				continue;
			}
			const informado = informados[key] != null && Number.isFinite(Number(informados[key]));
			const inicial: number | null = informado ? c(Number(informados[key])) : anterior;
			const final: number | null = inicial == null ? null : inicial + c(geracao[key] ?? 0);
			anterior = final;
			if (a === ano) out.push({ mes: key, saldoInicial: inicial == null ? null : inicial / 100, saldoFinal: final == null ? null : final / 100, informado });
		}
	}
	// a year before the início do controle: no saldo in any month
	if (out.length === 0) for (let m = 1; m <= 12; m++) out.push({ mes: chaveMes(ano, m), saldoInicial: null, saldoFinal: null, informado: false });
	return out;
}
