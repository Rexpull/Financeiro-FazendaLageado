/**
 * Fluxo de caixa (agrupado por centros de custo) in the client's layout: months as rows.
 * - Receitas by centro
 * - Despesas operacionais = centros CUSTEIO (backend bucket 1000), de investimento = centros INVESTIMENTO (bucket 2000)
 * - Financiamentos: Quitados (parcelas liquidadas) and Créditos novos (parcelas dos contratos novos)
 * Totalização: (A) Saldo operacional = R − desp. operacionais; (B) Investimentos realizados;
 * (C) Saldo após investimentos = A − B = R − D. Financiamentos ficam fora dos saldos.
 */
type Valores = Record<string, number>;

export type FluxoMesCentrosInput = {
	receitas?: Record<string, number | unknown>;
	despesas?: Record<string, { descricao?: string; filhos?: Record<string, number> }>;
	financiamentos?: {
		pagos?: Record<string, { valor: number }>;
		contratados?: Record<string, { valor: number }>;
		/** debits classified as financiamento in the selected accounts (new view's "Pagos") */
		pagosBanco?: number;
		creditosBanco?: number;
	};
};

export type LinhaFluxo = {
	receitas: Valores;
	operacionais: Valores;
	investimentos: Valores;
	totalReceitas: number;
	totalOperacionais: number;
	totalInvestimentos: number;
	quitados: number;
	creditosNovos: number;
	saldoOperacional: number; // A
	investimentosRealizados: number; // B
	saldoAposInvestimentos: number; // C (= R − D)
	lucratividade: number | null; // C ÷ R, %
};

export const CATEGORIA_CUSTEIO = '1000';
export const CATEGORIA_INVESTIMENTO = '2000';

/**
 * Início do controle, defined by the client on 2026-11-02: the Fluxo shows nothing before Oct/2026
 * (contracts and parcelas registered with older dates stay out of it). Same month as the Dashboard
 * (periodoDashboard.INICIO_CONTROLE).
 */
export const INICIO_FLUXO = { ano: 2026, mes: 10 };

/** First year offered in the Fluxo filter (the year of the início do controle). */
export const PRIMEIRO_ANO_FLUXO = INICIO_FLUXO.ano;

/** Is month `idx` (0–11) of `ano` before the início do controle? */
export const antesDoInicioFluxo = (ano: number | string, idx: number) => Number(ano) * 12 + idx < INICIO_FLUXO.ano * 12 + INICIO_FLUXO.mes - 1;

/** The 12 months of a year with the ones before the início do controle emptied (shown blank, out of the totals). */
export function cortarAntesDoInicioFluxo<T extends object>(meses: T[], ano: number | string): Array<T | Record<string, never>> {
	return meses.map((m, idx) => (antesDoInicioFluxo(ano, idx) ? {} : m));
}

/** How many years ahead the filters offer (planning with future financing parcelas and forecasts). */
export const ANOS_FUTUROS_FILTRO = 5;

/** Years of the Fluxo/Dashboard filters: from PRIMEIRO_ANO_FLUXO to 5 years ahead (2024…2031 in 2026). */
export function anosFiltroFluxo(hoje: Date = new Date()): string[] {
	const ultimo = Math.max(hoje.getFullYear() + ANOS_FUTUROS_FILTRO, PRIMEIRO_ANO_FLUXO);
	return Array.from({ length: ultimo - PRIMEIRO_ANO_FLUXO + 1 }, (_, i) => String(PRIMEIRO_ANO_FLUXO + i));
}

// No intermediate rounding: rateio values carry 3+ decimals and rounding per month makes the
// annual total drift a cent from the Dashboard. Values are rounded only when displayed.
const soma = (v: Valores) => Object.values(v).reduce((a, b) => a + (Number(b) || 0), 0);

const numeros = (obj: Record<string, unknown> | undefined): Valores => {
	const out: Valores = {};
	for (const [k, v] of Object.entries(obj ?? {})) {
		if (typeof v === 'number' && v !== 0) out[k] = v;
	}
	return out;
};

const somaValor = (obj: Record<string, { valor: number }> | undefined) =>
	Object.values(obj ?? {}).reduce((a, b) => a + (Number(b?.valor) || 0), 0);

function linha(receitas: Valores, operacionais: Valores, investimentos: Valores, quitados: number, creditosNovos: number): LinhaFluxo {
	const totalReceitas = soma(receitas);
	const totalOperacionais = soma(operacionais);
	const totalInvestimentos = soma(investimentos);
	const saldoOperacional = totalReceitas - totalOperacionais;
	const saldoAposInvestimentos = saldoOperacional - totalInvestimentos;
	return {
		receitas,
		operacionais,
		investimentos,
		totalReceitas,
		totalOperacionais,
		totalInvestimentos,
		quitados,
		creditosNovos,
		saldoOperacional,
		investimentosRealizados: totalInvestimentos,
		saldoAposInvestimentos,
		lucratividade: totalReceitas > 0 ? (saldoAposInvestimentos / totalReceitas) * 100 : null,
	};
}

export function montarFluxoMensal(meses: FluxoMesCentrosInput[]): {
	linhas: LinhaFluxo[];
	total: LinhaFluxo;
	/** Centro ids with any value in the year, per group (table columns). */
	colunas: { receitas: string[]; operacionais: string[]; investimentos: string[] };
} {
	const linhas = meses.map((m) =>
		linha(
			numeros(m.receitas),
			numeros(m.despesas?.[CATEGORIA_CUSTEIO]?.filhos),
			numeros(m.despesas?.[CATEGORIA_INVESTIMENTO]?.filhos),
			somaValor(m.financiamentos?.pagos),
			somaValor(m.financiamentos?.contratados),
		),
	);

	const acumular = (k: 'receitas' | 'operacionais' | 'investimentos') => {
		const out: Valores = {};
		for (const l of linhas) for (const [id, v] of Object.entries(l[k])) out[id] = (out[id] ?? 0) + v;
		return out;
	};
	const totReceitas = acumular('receitas');
	const totOperacionais = acumular('operacionais');
	const totInvestimentos = acumular('investimentos');
	const total = linha(
		totReceitas,
		totOperacionais,
		totInvestimentos,
		linhas.reduce((a, l) => a + l.quitados, 0),
		linhas.reduce((a, l) => a + l.creditosNovos, 0),
	);

	// Columns ordered by annual value (largest first)
	const ordenar = (v: Valores) => Object.keys(v).sort((a, b) => v[b] - v[a]);
	return {
		linhas,
		total,
		colunas: {
			receitas: ordenar(totReceitas),
			operacionais: ordenar(totOperacionais),
			investimentos: ordenar(totInvestimentos),
		},
	};
}
