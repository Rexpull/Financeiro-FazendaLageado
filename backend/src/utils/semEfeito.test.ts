import { describe, it, expect } from 'vitest';
import { agruparSemEfeito, grupoSemEfeito, totaisSemEfeito, type LinhaSemEfeito } from './semEfeito';

const P = { idPlanoTransferenciaEntreContas: 171, idPlanoAplicacaoResgateInvestimentos: 233, idPlanoEstornos: 309 };
const linha = (id: number, valor: number, idPlanoContas: number | null): LinhaSemEfeito => ({
	id,
	valor,
	idPlanoContas,
	dtMovimento: '2026-11-03T00:00:00.000Z',
	historico: `L${id}`,
	tipoMovimento: valor < 0 ? 'D' : 'C',
	idContaCorrente: 1,
	conta: 'BB GFS',
	bancoCodigo: '001',
	grupo: grupoSemEfeito(idPlanoContas, P),
});

describe('movimentações sem efeito (02/12/2026)', () => {
	it('group by the plano configured in Parâmetros; anything else is "outros"', () => {
		expect(grupoSemEfeito(171, P)).toBe('internas');
		expect(grupoSemEfeito(233, P)).toBe('aplicacoes');
		expect(grupoSemEfeito(309, P)).toBe('estornos');
		expect(grupoSemEfeito(5, P)).toBe('outros');
		expect(grupoSemEfeito(null, P)).toBe('outros');
		expect(grupoSemEfeito(171, null)).toBe('outros');
		expect(grupoSemEfeito(171, { ...P, idPlanoTransferenciaEntreContas: null })).toBe('outros');
	});

	it('same rules as the Conciliação modal: legacy plano 233 is aplicação, estornos win a tie (review 07/12/2026)', () => {
		expect(grupoSemEfeito(233, { idPlanoTransferenciaEntreContas: 171, idPlanoAplicacaoResgateInvestimentos: null, idPlanoEstornos: 309 })).toBe('aplicacoes');
		expect(grupoSemEfeito(233, null)).toBe('aplicacoes');
		expect(grupoSemEfeito(500, { idPlanoTransferenciaEntreContas: 500, idPlanoAplicacaoResgateInvestimentos: 500, idPlanoEstornos: 500 })).toBe('estornos');
		expect(grupoSemEfeito(500, { idPlanoTransferenciaEntreContas: 500, idPlanoAplicacaoResgateInvestimentos: 500 })).toBe('aplicacoes');
	});

	it('entradas, saídas and net exact to the cent', () => {
		expect(totaisSemEfeito([{ valor: 0.1 }, { valor: 0.2 }, { valor: -0.3 }, { valor: -145000 }])).toEqual({
			entradas: 0.3,
			saidas: 145000.3,
			liquido: -145000,
			quantidade: 4,
		});
		expect(totaisSemEfeito([])).toEqual({ entradas: 0, saidas: 0, liquido: 0, quantidade: 0 });
	});

	it('report order internas → aplicações → estornos; "Sem tipo definido" only when it has lines', () => {
		const grupos = agruparSemEfeito([linha(1, -145000, 171), linha(2, 145000, 171), linha(3, -2865301.44, 233), linha(4, 2777590.77, 233)]);
		expect(grupos.map((g) => g.grupo)).toEqual(['internas', 'aplicacoes', 'estornos']);
		expect(grupos[0].totais).toEqual({ entradas: 145000, saidas: 145000, liquido: 0, quantidade: 2 });
		expect(grupos[1].totais.liquido).toBe(-87710.67);
		expect(grupos[2].linhas).toEqual([]);
		expect(agruparSemEfeito([linha(5, -10, null)]).map((g) => g.grupo)).toEqual(['internas', 'aplicacoes', 'estornos', 'outros']);
	});
});
