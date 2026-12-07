import { resumoMesFluxo, somarResumos, type ResumoMesFluxo, type SaldoMes } from '../../../../../backend/src/utils/fluxoResumo';
import { antesDoInicioFluxo, type FluxoMesCentrosInput } from './fluxoMensalRegras';

/**
 * Rows of the new Fluxo de Caixa view (client's drawing, 02/12/2026): one per month plus the year.
 * Saldos come from the worker (global, all accounts) and are shown only when every account is selected.
 */
export type LinhaResumoFluxo = ResumoMesFluxo & {
	idx: number;
	/** before the início do controle: blank row */
	foraDoControle: boolean;
	/** no value at all in the month */
	semMovimento: boolean;
	saldoInicial: number | null;
	saldoFinal: number | null;
	saldoInformado: boolean;
};

export type TotalResumoFluxo = ResumoMesFluxo & { saldoInicial: number | null; saldoFinal: number | null; ultimoMes: number | null };

const temValor = (r: ResumoMesFluxo) => [r.receitas, r.custeio, r.investimentos, r.pagos, r.novos].some((v) => v !== 0);

export function montarResumoFluxo(
	meses: FluxoMesCentrosInput[],
	ano: number | string,
	saldos: SaldoMes[] | null,
	hoje: Date = new Date(),
): { linhas: LinhaResumoFluxo[]; total: TotalResumoFluxo } {
	const linhas: LinhaResumoFluxo[] = Array.from({ length: 12 }, (_, idx) => {
		const fora = antesDoInicioFluxo(ano, idx);
		const r = resumoMesFluxo(fora ? {} : ((meses[idx] ?? {}) as never));
		const s = saldos?.[idx];
		return {
			...r,
			idx,
			foraDoControle: fora,
			semMovimento: !temValor(r),
			saldoInicial: fora ? null : (s?.saldoInicial ?? null),
			saldoFinal: fora ? null : (s?.saldoFinal ?? null),
			saldoInformado: !fora && !!s?.informado,
		};
	});

	// The year goes up to the last month with movement, or the current month when it is this year
	const anoNum = Number(ano);
	const mesAtual = anoNum === hoje.getFullYear() ? hoje.getMonth() : anoNum < hoje.getFullYear() ? 11 : -1;
	const comMovimento = linhas.filter((l) => !l.foraDoControle && !l.semMovimento).map((l) => l.idx);
	const ultimoMes = Math.max(mesAtual, ...comMovimento, -1);
	const noControle = linhas.filter((l) => !l.foraDoControle && l.idx <= ultimoMes);
	const primeiro = noControle.find((l) => l.saldoInicial != null);
	const ultimo = [...noControle].reverse().find((l) => l.saldoFinal != null);

	return {
		linhas,
		total: {
			...somarResumos(linhas.filter((l) => !l.foraDoControle)),
			// yearly row: only the saldo inicial of its first month (client's rule)
			saldoInicial: primeiro?.saldoInicial ?? null,
			saldoFinal: ultimo?.saldoFinal ?? null,
			ultimoMes: ultimoMes >= 0 ? ultimoMes : null,
		},
	};
}

/** Month shown in "Evolução da disponibilidade" when the screen opens: the last one of the year in the control. */
export function mesInicialEvolucao(linhas: LinhaResumoFluxo[], total: TotalResumoFluxo): number | null {
	if (total.ultimoMes != null && !linhas[total.ultimoMes]?.foraDoControle) return total.ultimoMes;
	const dentro = linhas.filter((l) => !l.foraDoControle);
	return dentro.length ? dentro[0].idx : null;
}

/** Margin (fraction) as the screen shows it: "40,0%"; no revenue → "—". */
export const margemTxt = (m: number | null) => (m == null ? '—' : `${(m * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`);
