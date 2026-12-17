// Integration tests (video 16/12/2026): contract BB 930600044 showed parcela 1, due 09/11/2027, as
// "Vencido". The status saved in the database followed the old due date: the PUT wrote whatever status
// the screen sent and the daily job only ever marked parcelas Vencido, never back to Aberto.
import { SELF, env } from 'cloudflare:test';
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import schemaSql from './fixtures/schema.sql?raw';
import { validarParcelasVencidas } from '../backend/src/workers/validarParcelasVencidas';

const BASE = 'https://worker.test';
const db = (env as unknown as { DB: D1Database }).DB;

const FUTURO = '2099-11-09';
const PASSADO = '2000-11-09';

beforeAll(async () => {
	for (const sql of schemaSql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
		await db.prepare(sql).run();
	}
});

beforeEach(async () => {
	await db.prepare(`DELETE FROM parcelaFinanciamento`).run();
	await db.prepare(`DELETE FROM Financiamento`).run();
	await db.prepare(`INSERT INTO Financiamento (id, responsavel, dataContrato, valor, numeroContrato, modalidade) VALUES (1, 'JPT', '2026-11-17', 659649.21, 'BB 930600044', 'CUSTEIO')`).run();
	await db
		.prepare(
			`INSERT INTO parcelaFinanciamento (id, idFinanciamento, valor, status, numParcela, dt_lancamento, dt_vencimento, dt_liquidacao) VALUES
			 (1, 1, 458000, 'Vencido', 1, '2026-11-17', '${FUTURO}', NULL),
			 (2, 1, 419000, 'Aberto', 2, '2026-11-17', '${PASSADO}', NULL),
			 (3, 1, 100, 'Liquidado', 3, '2026-11-17', '${PASSADO}', '${PASSADO}'),
			 (4, 1, 200, 'Liquidado', 4, '2026-11-17', '${FUTURO}', '2026-11-20')`,
		)
		.run();
});

const status = async () =>
	Object.fromEntries(
		(await db.prepare(`SELECT id, status FROM parcelaFinanciamento ORDER BY id`).all<{ id: number; status: string }>()).results.map((p) => [p.id, p.status]),
	);

const put = (id: number, body: Record<string, unknown>) =>
	SELF.fetch(`${BASE}/api/parcelaFinanciamento/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const parcela = (id: number, dt_vencimento: string, statusEnviado: string, extra: Record<string, unknown> = {}) => ({
	idMovimentoBancario: null,
	idFinanciamento: 1,
	valor: 1000,
	numParcela: id,
	dt_vencimento,
	status: statusEnviado,
	dt_liquidacao: null,
	...extra,
});

describe('status da parcela acompanha o vencimento (vídeo 16/12/2026)', () => {
	it('the daily job puts a Vencido parcela due in the future back to Aberto, and still marks past due ones', async () => {
		await validarParcelasVencidas(db);
		expect(await status()).toEqual({ 1: 'Aberto', 2: 'Vencido', 3: 'Liquidado', 4: 'Liquidado' });
	});

	it('saving a parcela moved to the future with the old Vencido status stores Aberto', async () => {
		expect((await put(1, parcela(1, FUTURO, 'Vencido'))).status).toBe(200);
		expect((await status())[1]).toBe('Aberto');
	});

	it('saving an open parcela with a past due date stores Vencido', async () => {
		expect((await put(2, parcela(2, PASSADO, 'Aberto'))).status).toBe(200);
		expect((await status())[2]).toBe('Vencido');
	});

	it('a liquidated parcela stays Liquidado whatever its due date', async () => {
		expect((await put(4, parcela(4, FUTURO, 'Liquidado', { dt_liquidacao: '2026-11-20' }))).status).toBe(200);
		expect((await status())[4]).toBe('Liquidado');
	});

	it('a new parcela created with a future date and a stale Vencido is stored Aberto', async () => {
		const res = await SELF.fetch(`${BASE}/api/parcelaFinanciamento`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ ...parcela(5, FUTURO, 'Vencido'), dt_lancamento: '2026-12-16' }),
		});
		expect(res.status).toBeLessThan(300);
		const nova = await db.prepare(`SELECT status FROM parcelaFinanciamento WHERE numParcela = 5`).first<{ status: string }>();
		expect(nova?.status).toBe('Aberto');
	});
});
