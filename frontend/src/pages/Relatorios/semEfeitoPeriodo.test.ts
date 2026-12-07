import { describe, it, expect } from 'vitest';
import { intervaloDoMes, mesAtualISO, rotuloMes } from './semEfeitoPeriodo';

describe('período do relatório de movimentações sem efeito', () => {
	it('month → first and last day (February, leap year, December)', () => {
		expect(intervaloDoMes('2026-11')).toEqual({ inicio: '2026-11-01', fim: '2026-11-30' });
		expect(intervaloDoMes('2026-02')).toEqual({ inicio: '2026-02-01', fim: '2026-02-28' });
		expect(intervaloDoMes('2028-02')).toEqual({ inicio: '2028-02-01', fim: '2028-02-29' });
		expect(intervaloDoMes('2026-12')).toEqual({ inicio: '2026-12-01', fim: '2026-12-31' });
	});
	it('anything else is refused', () => {
		expect(intervaloDoMes('')).toBeNull();
		expect(intervaloDoMes('2026-13')).toBeNull();
		expect(intervaloDoMes('11/2026')).toBeNull();
	});
	it('labels and current month', () => {
		expect(rotuloMes('2026-03')).toBe('março de 2026');
		expect(mesAtualISO(new Date(2026, 0, 31))).toBe('2026-01');
	});
});
