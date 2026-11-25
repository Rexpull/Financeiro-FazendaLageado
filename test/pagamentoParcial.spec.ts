// Integration tests: a financing parcela paid with two or more bank debits (asked by the client on
// 25/11/2026). POST /api/parcelaFinanciamento/:id/pagamento-parcial splits the parcela in two in one
// transaction: the part paid now (liquidated by the debit) and the rest, open on the same due date.
import { SELF, env } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import schemaSql from './fixtures/schema.sql?raw';

const BASE = 'https://worker.test';
const db = (env as unknown as { DB: D1Database }).DB;

type Parcela = { id: number; valor: number; status: string; numParcela: number; dt_vencimento: string; dt_liquidacao: string | null; idMovimentoBancario: number | null };

beforeAll(async () => {
	for (const sql of schemaSql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
		await db.prepare(sql).run();
	}
	await db.prepare(`INSERT INTO banco (id, nome, codigo) VALUES (1, 'Sicredi', '748')`).run();
	await db.prepare(`INSERT INTO contaCorrente (id, tipo, idBanco, responsavel) VALUES (24, 'contaCorrente', 1, 'SICREDI JPT')`).run();
	await db.prepare(`INSERT INTO Financiamento (id, responsavel, dataContrato, valor, numeroContrato, modalidade) VALUES (1, 'JPT', '2026-01-10', 30000, 'SI-1', 'CUSTEIO')`).run();
	await db
		.prepare(
			`INSERT INTO parcelaFinanciamento (id, idFinanciamento, valor, status, numParcela, dt_lancamento, dt_vencimento) VALUES
			 (10, 1, 10000.10, 'Aberto', 1, '2026-01-10', '2026-12-10'),
			 (11, 1, 10000.20, 'Vencido', 2, '2026-01-10', '2026-10-10'),
			 (12, 1, 9999.70, 'Liquidado', 3, '2026-01-10', '2026-09-10')`,
		)
		.run();
	await db
		.prepare(
			`INSERT INTO MovimentoBancario (id, dtMovimento, historico, idContaCorrente, valor, saldo, identificador_ofx, tipoMovimento, modalidadeMovimento) VALUES
			 (100, '2026-12-10T00:00:00.000Z', 'DEBITO PARCELA 1', 24, -6000.05, 0, 'A|1', 'D', 'padrao'),
			 (101, '2026-12-11T00:00:00.000Z', 'DEBITO PARCELA 1 RESTO', 24, -4000.05, 0, 'A|2', 'D', 'padrao'),
			 (102, '2026-12-12T00:00:00.000Z', 'DEBITO PARCELA 2', 24, -3000, 0, 'A|3', 'D', 'padrao')`,
		)
		.run();
});

const pagarParcial = (id: number, body: unknown) =>
	SELF.fetch(`${BASE}/api/parcelaFinanciamento/${id}/pagamento-parcial`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const parcelas = async () =>
	(await db.prepare(`SELECT id, valor, status, numParcela, dt_vencimento, dt_liquidacao, idMovimentoBancario FROM parcelaFinanciamento WHERE idFinanciamento = 1 ORDER BY numParcela, id`).all<Parcela>()).results;

const somaAbertas = (l: Parcela[]) => Math.round(l.filter((p) => p.status !== 'Liquidado').reduce((s, p) => s + p.valor * 100, 0)) / 100;

describe('pagamento parcial de parcela de financiamento', () => {
	it('splits the parcela: the part paid is liquidated by the debit, the rest stays open on the same due date', async () => {
		const res = await pagarParcial(10, { valorPago: 6000.05, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 });
		expect(res.status).toBe(200);
		const r = (await res.json()) as { idParcelaPaga: number; idParcelaRestante: number; valorPago: number; valorRestante: number };
		expect(r).toMatchObject({ idParcelaPaga: 10, valorPago: 6000.05, valorRestante: 4000.05 });

		const lista = await parcelas();
		const parte = lista.filter((p) => p.numParcela === 1);
		expect(parte).toEqual([
			{ id: 10, valor: 6000.05, status: 'Liquidado', numParcela: 1, dt_vencimento: '2026-12-10', dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 },
			{ id: r.idParcelaRestante, valor: 4000.05, status: 'Aberto', numParcela: 1, dt_vencimento: '2026-12-10', dt_liquidacao: null, idMovimentoBancario: null },
		]);
		// the contract total did not change: 10.000,10 + 10.000,20 + 9.999,70
		expect(Math.round(lista.reduce((s, p) => s + p.valor * 100, 0))).toBe(3000000);
		expect(somaAbertas(lista)).toBe(14000.25);
	});

	it('the second debit liquidates the rest with the usual PUT, and the parcela is fully paid', async () => {
		await pagarParcial(10, { valorPago: 6000.05, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 });
		const resto = (await parcelas()).find((p) => p.numParcela === 1 && p.status !== 'Liquidado')!;
		const put = await SELF.fetch(`${BASE}/api/parcelaFinanciamento/${resto.id}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...resto, status: 'Liquidado', dt_liquidacao: '2026-12-11', idMovimentoBancario: 101 }),
		});
		expect(put.status).toBe(200);
		const pagas = (await parcelas()).filter((p) => p.numParcela === 1);
		expect(pagas.every((p) => p.status === 'Liquidado')).toBe(true);
		expect(pagas.map((p) => p.idMovimentoBancario)).toEqual([100, 101]);
	});

	it('an overdue parcela keeps the rest as overdue', async () => {
		await pagarParcial(11, { valorPago: 3000, dt_liquidacao: '2026-12-12', idMovimentoBancario: 102 });
		const parte = (await parcelas()).filter((p) => p.numParcela === 2);
		expect(parte.map((p) => [p.valor, p.status])).toEqual([
			[3000, 'Liquidado'],
			[7000.2, 'Vencido'],
		]);
	});

	it('refuses a value that is not smaller than the parcela, a paid parcela and missing data, changing nothing', async () => {
		const antes = await parcelas();
		const erro = async (res: Response) => ({ status: res.status, error: ((await res.json()) as { error: string }).error });
		expect(await erro(await pagarParcial(10, { valorPago: 10000.1, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 }))).toEqual({
			status: 400,
			error: 'O valor pago não é menor que a parcela: liquide a parcela inteira.',
		});
		expect(await erro(await pagarParcial(10, { valorPago: 0, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 }))).toMatchObject({ status: 400 });
		expect(await erro(await pagarParcial(12, { valorPago: 100, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 }))).toEqual({
			status: 400,
			error: 'Esta parcela já está liquidada.',
		});
		expect(await erro(await pagarParcial(10, { valorPago: 100, dt_liquidacao: '10/12/2026', idMovimentoBancario: 100 }))).toMatchObject({ status: 400 });
		expect(await erro(await pagarParcial(999, { valorPago: 100, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 }))).toEqual({
			status: 400,
			error: 'Parcela não encontrada.',
		});
		expect(await parcelas()).toEqual(antes);
	});

	it('the rest can be paid partially again (three debits for one parcela)', async () => {
		await pagarParcial(10, { valorPago: 5000, dt_liquidacao: '2026-12-10', idMovimentoBancario: 100 });
		const resto = (await parcelas()).find((p) => p.numParcela === 1 && p.status !== 'Liquidado')!;
		expect((await pagarParcial(resto.id, { valorPago: 3000, dt_liquidacao: '2026-12-11', idMovimentoBancario: 101 })).status).toBe(200);
		const parte = (await parcelas()).filter((p) => p.numParcela === 1);
		expect(parte.map((p) => [p.valor, p.status])).toEqual([
			[5000, 'Liquidado'],
			[3000, 'Liquidado'],
			[2000.1, 'Aberto'],
		]);
	});
});
