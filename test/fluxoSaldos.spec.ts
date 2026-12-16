// Integration: the new Fluxo de Caixa view (client, 02/12/2026) — "Pagos" from the bank lines, its detail, and the
// global saldo inicial informed by the user and carried month to month (GET /api/fluxoCaixa/saldos).
import { SELF, env } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import schemaSql from './fixtures/schema.sql?raw';

const BASE = 'https://worker.test';
const db = (env as unknown as { DB: D1Database }).DB;

type Saldo = { mes: string; saldoInicial: number | null; saldoFinal: number | null; informado: boolean };

beforeAll(async () => {
	for (const sql of schemaSql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
		await db.prepare(sql).run();
	}
	await db.prepare(`INSERT INTO banco (id, nome, codigo) VALUES (1, 'BB', '001')`).run();
	await db.prepare(`INSERT INTO contaCorrente (id, tipo, idBanco, responsavel) VALUES (24, 'contaCorrente', 1, 'BB GFS'), (53, 'contaCorrente', 1, 'SANTANDER RLF')`).run();
	await db
		.prepare(
			`INSERT INTO CentroCustos (id, descricao, tipo, tipoReceitaDespesa) VALUES
			 (42, 'Leite', 'CUSTEIO', 'DESPESA'), (50, 'Máquinas', 'INVESTIMENTO', 'DESPESA'), (60, 'Venda de leite', 'CUSTEIO', 'RECEITA')`,
		)
		.run();
	await db.prepare(`INSERT INTO Financiamento (id, idBanco, responsavel, dataContrato, valor, numeroContrato) VALUES (7, 1, 'RLF', '2026-11-05', 900, 'ST-7')`).run();
	await db.prepare(`INSERT INTO parcelaFinanciamento (id, idFinanciamento, valor, status, numParcela, dt_vencimento) VALUES (70, 7, 900, 'Aberto', 1, '2027-01-10')`).run();
	await db
		.prepare(
			`INSERT INTO MovimentoBancario (id, dtMovimento, historico, idContaCorrente, valor, saldo, identificador_ofx, tipoMovimento, modalidadeMovimento, idCentroCustos, idFinanciamento) VALUES
			 (1, '2026-11-02T00:00:00.000Z', 'Venda de leite', 24, 5000, 0, 'M1', 'C', 'padrao', 60, NULL),
			 (2, '2026-11-03T00:00:00.000Z', 'Ração', 24, -3000, 0, 'M2', 'D', 'padrao', 42, NULL),
			 (3, '2026-11-04T00:00:00.000Z', 'Trator', 53, -800, 0, 'M3', 'D', 'padrao', 50, NULL),
			 (4, '2026-11-10T00:00:00.000Z', 'Parcela Sicredi', 24, -1000, 0, 'M4', 'D', 'financiamento', NULL, 7),
			 (5, '2026-11-11T00:00:00.000Z', 'Parcela Santander', 53, -500, 0, 'M5', 'D', 'financiamento', NULL, NULL),
			 (6, '2026-11-12T00:00:00.000Z', 'Liberação crédito', 53, 900, 0, 'M6', 'C', 'financiamento', NULL, 7),
			 (7, '2026-11-13T00:00:00.000Z', 'Transferência', 24, -4000, 0, 'M7', 'D', 'transferencia', NULL, NULL),
			 (8, '2026-12-02T00:00:00.000Z', 'Venda de leite', 24, 4000, 0, 'M8', 'C', 'padrao', 60, NULL),
			 (9, '2026-12-03T00:00:00.000Z', 'Ração', 24, -3700, 0, 'M9', 'D', 'padrao', 42, NULL)`,
		)
		.run();
});

const fluxo = async (contas: string[]) =>
	(await (
		await SELF.fetch(`${BASE}/api/fluxoCaixa`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ano: '2026', contas, tipoAgrupamento: 'centros' }) })
	).json()) as { dadosMensais: Array<{ financiamentos: { pagosBanco: number; creditosBanco: number } }> };

const saldos = async (ano: number) => {
	const res = await SELF.fetch(`${BASE}/api/fluxoCaixa/saldos?ano=${ano}`);
	expect(res.status).toBe(200);
	return ((await res.json()) as { saldos: Saldo[] }).saldos;
};

const informar = (mes: string, valor: number | null) =>
	SELF.fetch(`${BASE}/api/fluxoCaixa/saldo-inicial`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mes, valor }) });

describe('novo visual do Fluxo de Caixa: pagos pelo banco e saldo inicial', () => {
	it('"Pagos" = financing debits of the selected accounts; credits counted apart', async () => {
		expect((await fluxo(['24', '53'])).dadosMensais[10].financiamentos).toMatchObject({ pagosBanco: 1500, creditosBanco: 900 });
		expect((await fluxo(['24'])).dadosMensais[10].financiamentos).toMatchObject({ pagosBanco: 1000, creditosBanco: 0 });
	});

	it('detail of "Pagos" lists those debits, with the contract when linked', async () => {
		const params = new URLSearchParams({ planoId: 'todos', tipo: 'financiamentos', subtipo: 'pagosBanco', mes: '10', ano: '2026', tipoAgrupamento: 'centros', contas: '24,53' });
		const det = (await (await SELF.fetch(`${BASE}/api/fluxoCaixa/detalhar?${params}`)).json()) as Array<{ id: number; descricao: string; valor: number; conta: string }>;
		expect(det.map((d) => [d.id, d.valor, d.conta])).toEqual([
			[4, 1000, 'BB GFS'],
			[5, 500, 'SANTANDER RLF'],
		]);
		expect(det[0].descricao).toBe('Parcela Sicredi · contrato ST-7');
		// no account selected: empty, like the cell (review 07/12/2026)
		params.delete('contas');
		expect(await (await SELF.fetch(`${BASE}/api/fluxoCaixa/detalhar?${params}`)).json()).toEqual([]);
	});

	it('no saldo informed: no saldo in any month', async () => {
		expect((await saldos(2026)).every((s) => s.saldoInicial === null)).toBe(true);
	});

	it('informed saldo of November carries to December (global, all accounts; sem efeito left out)', async () => {
		expect((await informar('2026-11', 500)).status).toBe(200);
		const s = await saldos(2026);
		// Nov: 5000 − 3000 − 800 − 1500 (pagos) + 900 (novos = parcelas of the contract signed in Nov) = 600
		expect(s[10]).toEqual({ mes: '2026-11', saldoInicial: 500, saldoFinal: 1100, informado: true });
		// Dec: 4000 − 3700 = 300
		expect(s[11]).toEqual({ mes: '2026-12', saldoInicial: 1100, saldoFinal: 1400, informado: false });
		// next year starts where December ended
		expect((await saldos(2027))[0]).toMatchObject({ mes: '2027-01', saldoInicial: 1400, informado: false });
	});

	it('editing a later month overrides the carried value; clearing it goes back to carrying', async () => {
		await informar('2026-11', 500);
		await informar('2026-12', -250.5);
		expect((await saldos(2026))[11]).toEqual({ mes: '2026-12', saldoInicial: -250.5, saldoFinal: 49.5, informado: true });
		expect((await informar('2026-12', null)).status).toBe(200);
		expect((await saldos(2026))[11]).toMatchObject({ saldoInicial: 1100, informado: false });
	});

	it('refuses an invalid month, value or year', async () => {
		expect((await informar('2026-13', 1)).status).toBe(400);
		expect((await informar('11/2026', 1)).status).toBe(400);
		// (NaN would travel as null in JSON, which means "clear")
		expect((await SELF.fetch(`${BASE}/api/fluxoCaixa/saldo-inicial`, { method: 'PUT', body: JSON.stringify({ mes: '2026-11', valor: 'abc' }) })).status).toBe(400);
		expect((await informar('2026-11', 2e12)).status).toBe(400);
		expect((await SELF.fetch(`${BASE}/api/fluxoCaixa/saldos?ano=abc`)).status).toBe(400);
	});
});
