// Integration tests: one financing parcela paid by several bank debits at once (asked by the client on 30/11/2026,
// contract ST ROTATIVO: parcela of 150.000 paid by two PIX of 100.000 and 50.000).
// POST /api/parcelaFinanciamento/:id/pagamento-varios-debitos splits the parcela in one transaction.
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
	await db.prepare(`INSERT INTO banco (id, nome, codigo) VALUES (1, 'Santander', '033')`).run();
	await db.prepare(`INSERT INTO contaCorrente (id, tipo, idBanco, responsavel) VALUES (53, 'contaCorrente', 1, 'SANTANDER RLF')`).run();
	await db.prepare(`INSERT INTO Financiamento (id, responsavel, dataContrato, valor, numeroContrato, modalidade) VALUES (206, 'RLF', '2026-10-30', 250000, 'ST ROTATIVO 30 OUT 26', 'ROTATIVO')`).run();
	await db
		.prepare(
			`INSERT INTO parcelaFinanciamento (id, idFinanciamento, valor, status, numParcela, dt_lancamento, dt_vencimento) VALUES
			 (800, 206, 150000, 'Aberto', 1, '2026-10-30', '2026-11-10'),
			 (801, 206, 100000, 'Vencido', 2, '2026-10-30', '2026-11-20'),
			 (802, 206, 100, 'Liquidado', 3, '2026-10-30', '2026-11-30'),
			 (803, 206, 40000, 'Aberto', 4, '2026-10-30', '2026-12-30')`,
		)
		.run();
	await db
		.prepare(
			`INSERT INTO MovimentoBancario (id, dtMovimento, historico, idContaCorrente, valor, saldo, identificador_ofx, tipoMovimento, modalidadeMovimento, idFinanciamento) VALUES
			 (16310, '2026-10-30T00:00:00.000Z', 'PIX ENVIADO GERALDO', 53, -100000, 0, 'S|1', 'D', 'financiamento', 206),
			 (16311, '2026-10-30T00:00:00.000Z', 'PIX ENVIADO GERALDO', 53, -50000, 0, 'S|2', 'D', 'financiamento', 206),
			 (1, '2026-11-20T00:00:00.000Z', 'DEBITO A', 53, -30000, 0, 'S|3', 'D', 'padrao', NULL),
			 (2, '2026-11-21T00:00:00.000Z', 'DEBITO B', 53, -20000.5, 0, 'S|4', 'D', 'padrao', NULL),
			 (3, '2026-11-22T00:00:00.000Z', 'DEBITO C', 53, -95000, 0, 'S|5', 'D', 'padrao', NULL),
			 (4, '2026-11-23T00:00:00.000Z', 'CREDITO', 53, 7000, 0, 'S|6', 'C', 'padrao', NULL),
			 (5, '2026-11-24T00:00:00.000Z', 'DEBITO E', 53, -60000, 0, 'S|7', 'D', 'padrao', NULL)`,
		)
		.run();
});

const pagar = (id: number, body: unknown) =>
	SELF.fetch(`${BASE}/api/parcelaFinanciamento/${id}/pagamento-varios-debitos`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body),
	});

const parcelas = async (num?: number) =>
	(
		await db
			.prepare(`SELECT id, valor, status, numParcela, dt_vencimento, dt_liquidacao, idMovimentoBancario FROM parcelaFinanciamento WHERE idFinanciamento = 206 ORDER BY numParcela, id`)
			.all<Parcela>()
	).results.filter((p) => num == null || p.numParcela === num);

describe('parcela paga com vários débitos', () => {
	it("Ronaldo's case: 100.000 + 50.000 liquidate the 150.000 parcela, one part per debit, same number and due date", async () => {
		const res = await pagar(800, {
			pagamentos: [
				{ valor: 100000, idMovimentoBancario: 16310 },
				{ valor: 50000, idMovimentoBancario: 16311 },
			],
			dt_liquidacao: '2026-11-10',
			quitar: false,
		});
		expect(res.status).toBe(200);
		const r = (await res.json()) as { partes: Array<{ idParcela: number }>; idParcelaRestante: number | null; valorRestante: number | null };
		expect(r.idParcelaRestante).toBeNull();
		expect(r.partes[0].idParcela).toBe(800);

		const p1 = await parcelas(1);
		expect(p1.map(({ valor, status, dt_vencimento, dt_liquidacao, idMovimentoBancario }) => ({ valor, status, dt_vencimento, dt_liquidacao, idMovimentoBancario }))).toEqual([
			{ valor: 50000, status: 'Liquidado', dt_vencimento: '2026-11-10', dt_liquidacao: '2026-11-10', idMovimentoBancario: 16311 },
			{ valor: 100000, status: 'Liquidado', dt_vencimento: '2026-11-10', dt_liquidacao: '2026-11-10', idMovimentoBancario: 16310 },
		]);
		// the other parcelas are untouched
		expect((await parcelas(2))[0]).toMatchObject({ id: 801, valor: 100000, status: 'Vencido', idMovimentoBancario: null });
	});

	it('less than the parcela: the rest stays open with the same status (overdue stays overdue)', async () => {
		const res = await pagar(801, {
			pagamentos: [
				{ valor: 30000, idMovimentoBancario: 1 },
				{ valor: 20000.5, idMovimentoBancario: 2 },
			],
			dt_liquidacao: '2026-11-25',
			quitar: false,
		});
		expect(res.status).toBe(200);
		expect((await res.json()) as object).toMatchObject({ valorRestante: 49999.5 });
		expect((await parcelas(2)).map((p) => [p.valor, p.status, p.idMovimentoBancario])).toEqual([
			[20000.5, 'Liquidado', 2],
			[30000, 'Liquidado', 1],
			[49999.5, 'Vencido', null],
		]);
	});

	it('less than the parcela with "quitar": the parcela is closed with the discount, nothing stays open', async () => {
		const res = await pagar(801, {
			pagamentos: [
				{ valor: 30000, idMovimentoBancario: 1 },
				{ valor: 20000.5, idMovimentoBancario: 2 },
			],
			dt_liquidacao: '2026-11-25',
			quitar: true,
		});
		expect(res.status).toBe(200);
		const p2 = await parcelas(2);
		expect(p2.map((p) => p.valor)).toEqual([20000.5, 30000]);
		expect(p2.every((p) => p.status === 'Liquidado')).toBe(true);
	});

	it('refuses a paid parcela, a repeated debit, debits that overflow and missing data, changing nothing', async () => {
		const antes = await parcelas();
		const erro = async (res: Response) => ({ status: res.status, error: ((await res.json()) as { error: string }).error });
		const dois = [
			{ valor: 10, idMovimentoBancario: 1 },
			{ valor: 20, idMovimentoBancario: 2 },
		];
		expect(await erro(await pagar(802, { pagamentos: dois, dt_liquidacao: '2026-11-30' }))).toEqual({ status: 400, error: 'Esta parcela já está liquidada.' });
		expect(
			await erro(
				await pagar(800, {
					pagamentos: [
						{ valor: 10, idMovimentoBancario: 1 },
						{ valor: 20, idMovimentoBancario: 1 },
					],
					dt_liquidacao: '2026-11-10',
				}),
			),
		).toEqual({ status: 400, error: 'O mesmo débito foi escolhido duas vezes.' });
		expect(
			await erro(
				// parcela of 40.000: 20.000,50 fits, then 30.000 no longer fits before the last debit
				await pagar(803, {
					pagamentos: [
						{ valor: 30000, idMovimentoBancario: 1 },
						{ valor: 20000.5, idMovimentoBancario: 2 },
						{ valor: 95000, idMovimentoBancario: 3 },
					],
					dt_liquidacao: '2026-11-10',
				}),
			),
		).toMatchObject({ status: 400 });
		expect(await erro(await pagar(800, { pagamentos: dois, dt_liquidacao: '10/11/2026' }))).toMatchObject({ status: 400 });
		expect(await erro(await pagar(800, { pagamentos: [], dt_liquidacao: '2026-11-10' }))).toMatchObject({ status: 400 });
		expect(await erro(await pagar(999, { pagamentos: dois, dt_liquidacao: '2026-11-10' }))).toEqual({ status: 400, error: 'Parcela não encontrada.' });
		expect(await parcelas()).toEqual(antes);
	});

	it('uses the value of the bank line, not the one sent by the screen (review 07/12/2026)', async () => {
		const res = await pagar(801, {
			pagamentos: [
				{ valor: 1, idMovimentoBancario: 1 },
				{ valor: 1, idMovimentoBancario: 2 },
			],
			dt_liquidacao: '2026-11-25',
			quitar: false,
		});
		expect(res.status).toBe(200);
		expect((await parcelas(2)).map((p) => p.valor)).toEqual([20000.5, 30000, 49999.5]);
	});

	it('a debit pays one parcela only: one already used (any contract) is refused, in both routes', async () => {
		const ok = await pagar(800, { pagamentos: [{ valor: 0, idMovimentoBancario: 16310 }, { valor: 0, idMovimentoBancario: 16311 }], dt_liquidacao: '2026-11-10' });
		expect(ok.status).toBe(200);
		const antes = await parcelas();
		const varios = await pagar(801, { pagamentos: [{ valor: 0, idMovimentoBancario: 16310 }, { valor: 0, idMovimentoBancario: 1 }], dt_liquidacao: '2026-11-25' });
		expect(varios.status).toBe(400);
		expect(((await varios.json()) as { error: string }).error).toBe('Um dos débitos já pagou a parcela 1 do contrato ST ROTATIVO 30 OUT 26.');
		const parcial = await SELF.fetch(`${BASE}/api/parcelaFinanciamento/801/pagamento-parcial`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ valorPago: 100, dt_liquidacao: '2026-11-25', idMovimentoBancario: 16311 }),
		});
		expect(parcial.status).toBe(400);
		expect(await parcelas()).toEqual(antes);
	});

	it('only debits pay parcelas, and the lines must exist', async () => {
		const credito = await pagar(801, { pagamentos: [{ valor: 0, idMovimentoBancario: 4 }, { valor: 0, idMovimentoBancario: 1 }], dt_liquidacao: '2026-11-25' });
		expect(((await credito.json()) as { error: string }).error).toBe('Só débitos pagam parcelas.');
		const inexistente = await pagar(801, { pagamentos: [{ valor: 0, idMovimentoBancario: 999 }, { valor: 0, idMovimentoBancario: 1 }], dt_liquidacao: '2026-11-25' });
		expect(((await inexistente.json()) as { error: string }).error).toBe('Lançamento bancário não encontrado.');
	});

	it('two requests at the same time (double click) never liquidate the parcela twice', async () => {
		const corpo = { pagamentos: [{ valor: 0, idMovimentoBancario: 1 }, { valor: 0, idMovimentoBancario: 5 }], dt_liquidacao: '2026-11-25', quitar: false };
		const respostas = await Promise.all([pagar(801, corpo), pagar(801, corpo)]);
		expect(respostas.map((r) => r.status).sort()).toEqual([200, 400]);
		// one liquidated part per debit and the rest open, exactly once
		expect((await parcelas(2)).map((p) => [p.valor, p.status, p.idMovimentoBancario])).toEqual([
			[30000, 'Liquidado', 1],
			[60000, 'Liquidado', 5],
			[10000, 'Vencido', null],
		]);
	});

	it('the old single partial payment still works the same', async () => {
		const res = await SELF.fetch(`${BASE}/api/parcelaFinanciamento/800/pagamento-parcial`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ valorPago: 100000, dt_liquidacao: '2026-11-10', idMovimentoBancario: 16310 }),
		});
		expect(res.status).toBe(200);
		expect((await parcelas(1)).map((p) => [p.valor, p.status])).toEqual([
			[100000, 'Liquidado'],
			[50000, 'Aberto'],
		]);
	});
});
