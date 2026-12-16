/**
 * "Movimentações sem efeito" report (asked by the client on 02/12/2026): every line classified as
 * transferência in the period, split by kind — internal transfers, investment applications/redemptions and
 * reversals/duplicates — with entradas, saídas and the net of each group. Kind = the plano chosen in the
 * Conciliação, as configured in Parâmetros.
 */
export type GrupoSemEfeito = 'internas' | 'aplicacoes' | 'estornos' | 'outros';

export const GRUPOS_SEM_EFEITO: Array<{ grupo: GrupoSemEfeito; titulo: string; descricao: string }> = [
	{ grupo: 'internas', titulo: 'Movimentações internas', descricao: 'Transferências entre contas da fazenda: entradas e saídas deveriam se anular.' },
	{ grupo: 'aplicacoes', titulo: 'Aplicações e resgates', descricao: 'Dinheiro que foi para aplicações (saídas) ou voltou delas (entradas).' },
	{ grupo: 'estornos', titulo: 'Estornos e duplicidades', descricao: 'Devoluções e lançamentos duplicados: deveriam se anular.' },
	{ grupo: 'outros', titulo: 'Sem tipo definido', descricao: 'Classificadas como sem efeito sem o plano de um dos três tipos.' },
];

export type ParametrosSemEfeito = {
	idPlanoTransferenciaEntreContas?: number | null;
	idPlanoAplicacaoResgateInvestimentos?: number | null;
	idPlanoEstornos?: number | null;
};

/** Plano of "Aplicação/Resgate" used before the parameter existed (the Conciliação modal treats it the same way). */
export const PLANO_APLICACAO_LEGADO = 233;

/** Same order as the Conciliação modal (ConciliarPlano, "sem efeito" tab): estornos, aplicações, internas. */
export function grupoSemEfeito(idPlanoContas: number | null | undefined, p: ParametrosSemEfeito | null | undefined): GrupoSemEfeito {
	const id = idPlanoContas == null ? null : Number(idPlanoContas);
	if (id == null) return 'outros';
	if (p?.idPlanoEstornos != null && id === Number(p.idPlanoEstornos)) return 'estornos';
	if ((p?.idPlanoAplicacaoResgateInvestimentos != null && id === Number(p.idPlanoAplicacaoResgateInvestimentos)) || id === PLANO_APLICACAO_LEGADO) return 'aplicacoes';
	if (p?.idPlanoTransferenciaEntreContas != null && id === Number(p.idPlanoTransferenciaEntreContas)) return 'internas';
	return 'outros';
}

export type LinhaSemEfeito = {
	id: number;
	dtMovimento: string;
	historico: string;
	valor: number;
	tipoMovimento: 'C' | 'D' | string;
	idContaCorrente: number;
	conta: string;
	bancoCodigo: string | null;
	idPlanoContas: number | null;
	grupo: GrupoSemEfeito;
};

export type TotaisSemEfeito = { entradas: number; saidas: number; liquido: number; quantidade: number };

const centavos = (v: number) => Math.round((Number(v) || 0) * 100);

/** Entradas (credits, positive), saídas (debits, positive) and net = entradas − saídas, exact to the cent. */
export function totaisSemEfeito(linhas: Array<Pick<LinhaSemEfeito, 'valor'>>): TotaisSemEfeito {
	let e = 0;
	let s = 0;
	for (const l of linhas) {
		const c = centavos(l.valor);
		if (c >= 0) e += c;
		else s += -c;
	}
	return { entradas: e / 100, saidas: s / 100, liquido: (e - s) / 100, quantidade: linhas.length };
}

/** Lines by group, in the report order; "Sem tipo definido" only when it has lines. */
export function agruparSemEfeito(linhas: LinhaSemEfeito[]) {
	return GRUPOS_SEM_EFEITO.map((g) => {
		const doGrupo = linhas.filter((l) => l.grupo === g.grupo);
		return { ...g, linhas: doGrupo, totais: totaisSemEfeito(doGrupo) };
	}).filter((g) => g.grupo !== 'outros' || g.linhas.length > 0);
}
