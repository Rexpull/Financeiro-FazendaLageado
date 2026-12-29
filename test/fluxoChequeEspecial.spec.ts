// Integration tests (23/12/2026): cheque especial (rotativo tied to an account) and the valor liberado of a
// renegotiation in the Fluxo de Caixa — contract API, POST /api/fluxoCaixa and GET /api/fluxoCaixa/detalhar —
// against an isolated local D1 seeded with the production schema snapshot (test/fixtures/schema.sql), which does not
// have the two new columns yet: the API must add them.
import { env, SELF } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import { SignJWT } from 'jose';
import schemaSql from './fixtures/schema.sql?raw';
import { resumoMesFluxo } from '../backend/src/utils/fluxoResumo';

const BASE = 'https://worker.test';
const db = (env as unknown as { DB: D1Database }).DB;
const SANTANDER = 53;
const BB = 24;

let authHeader: Record<string, string> = {};
async function prepararAuth() {
	const secret = (env as unknown as { JWT_SECRET?: string }).JWT_SECRET;
	if (!secret) return;
	await db.prepare(`INSERT INTO usuario (id, nome, usuario, email, senha) VALUES (1, 'Teste', 'teste', 'teste@fazenda.test', 'x')`).run();
	const token = await new SignJWT({ id: 1, email: 'teste@fazenda.test' })
		.setProtectedHeader({ alg: 'HS256' })
		.setIssuedAt()
		.setExpirationTime('1h')
		.sign(new TextEncoder().encode(secret));
	authHeader = { Authorization: `Bearer ${token}` };
}

async function applySchema() {
	const statements = schemaSql
		.split(/;\s*\n/)
		.map((s) => s.replace(/^\s*--.*$/gm, '').trim())
		.filter(Boolean);
	for (const sql of statements) await db.prepare(sql).run();
}

const api = (path: string, init: RequestInit = {}) =>
	SELF.fetch(`${BASE}${path}`, { ...init, headers: { 'Content-Type': 'application/json', ...authHeader, ...(init.headers ?? {}) } });

async function criarContrato(dados: Record<string, unknown>): Promise<number> {
	const res = await api('/api/financiamento', { method: 'POST', body: JSON.stringify(dados) });
	expect(res.status).toBe(201);
	return ((await res.json()) as { id: number }).id;
}

type Linha = { id: number; data: string; descricao: string; valor: number; conta: string };
type Contrato = { numeroContrato: string; contas?: string[]; valorTotal: number; modalidade?: string | null; valorLiberado?: number | null };

async function detalhe<T>(subtipo: 'pagosBanco' | 'contratados', mes: number, contas: number[]): Promise<T> {
	const params = new URLSearchParams({ planoId: 'todos', tipo: 'financiamentos', subtipo, mes: String(mes), ano: '2026', tipoAgrupamento: 'centros', contas: contas.join(',') });
	const res = await api(`/api/fluxoCaixa/detalhar?${params}`);
	expect(res.status).toBe(200);
	return (await res.json()) as T;
}

async function fluxo(contas: number[]) {
	const res = await api('/api/fluxoCaixa', { method: 'POST', body: JSON.stringify({ ano: '2026', contas: contas.map(String), tipoAgrupamento: 'centros' }) });
	expect(res.status).toBe(200);
	const { dadosMensais } = (await res.json()) as { dadosMensais: Parameters<typeof resumoMesFluxo>[0][] };
	return dadosMensais.map((m) => resumoMesFluxo(m));
}

let idRotativo = 0;
let idReneg = 0;

describe('cheque especial e valor liberado no Fluxo (23/12/2026)', () => {
	beforeAll(async () => {
		await applySchema();
		await prepararAuth();
		await db.prepare(`INSERT INTO banco (id, nome, codigo) VALUES (74, 'SANTANDER', '033'), (1, 'BANCO DO BRASIL', '001')`).run();
		await db
			.prepare(`INSERT INTO contaCorrente (id, tipo, idBanco, responsavel) VALUES (${SANTANDER}, 'contaCorrente', 74, 'SANTANDER RLF'), (${BB}, 'contaCorrente', 1, 'BB GFS')`)
			.run();
		idRotativo = await criarContrato({
			idBanco: 74, responsavel: 'RLF', dataContrato: '2026-10-30', valor: 150000, numeroContrato: 'ST ROTATIVO 30 OUT 26',
			modalidade: 'ROTATIVO', idContaCorrente: SANTANDER, valorLiberado: 999,
		});
		idReneg = await criarContrato({
			idBanco: 1, responsavel: 'RLF', dataContrato: '2026-11-08', valor: 630000, numeroContrato: 'BB 223711930',
			modalidade: 'RENEGOCIACAO', valorLiberado: 40000, idContaCorrente: SANTANDER,
		});
		await db
			.prepare(
				`INSERT INTO parcelaFinanciamento (idFinanciamento, valor, status, numParcela, dt_vencimento, dt_liquidacao) VALUES
				 (?, 150000, 'Liquidado', 1, '2026-11-10', '2026-11-03'), (?, 740000, 'Aberto', 1, '2027-11-08', NULL)`,
			)
			.bind(idRotativo, idReneg)
			.run();
		// the limit paid a PIX to another own account on 30/10 and was covered on 03/11 (as conciliated in production)
		await db
			.prepare(
				`INSERT INTO MovimentoBancario (id, dtMovimento, historico, idContaCorrente, valor, saldo, identificador_ofx, tipoMovimento, modalidadeMovimento, idFinanciamento) VALUES
				 (16310, '2026-10-30T00:00:00.000Z', 'PIX ENVIADO GERALDO', ${SANTANDER}, -100000, 0, 'OFX-1', 'D', 'financiamento', ?1),
				 (16311, '2026-10-30T00:00:00.000Z', 'PIX ENVIADO GERALDO', ${SANTANDER}, -50000, 0, 'OFX-2', 'D', 'financiamento', ?1),
				 (16240, '2026-10-30T00:00:00.000Z', 'PIX RECEBIDO RONALDO', ${BB}, 150000, 0, 'OFX-3', 'C', 'transferencia', NULL),
				 (16458, '2026-11-03T00:00:00.000Z', 'PIX ENVIADO RONALDO', ${BB}, -145000, 0, 'OFX-4', 'D', 'transferencia', NULL),
				 (16491, '2026-11-03T00:00:00.000Z', 'PIX RECEBIDO RONALDO', ${SANTANDER}, 145000, 0, 'OFX-5', 'C', 'financiamento', ?1),
				 (17000, '2026-11-20T00:00:00.000Z', 'PARCELA OUTRO CONTRATO', ${BB}, -1234.56, 0, 'OFX-6', 'D', 'financiamento', NULL)`,
			)
			.bind(idRotativo)
			.run();
	});

	it('the API saves the account only on a rotativo and the valor liberado only on a renegotiation; an edit without them keeps them', async () => {
		const linha = (id: number) => db.prepare(`SELECT valorLiberado, idContaCorrente FROM Financiamento WHERE id = ?`).bind(id).first();
		expect(await linha(idRotativo)).toEqual({ valorLiberado: null, idContaCorrente: SANTANDER });
		expect(await linha(idReneg)).toEqual({ valorLiberado: 40000, idContaCorrente: null });
		const res = await api(`/api/financiamento/${idRotativo}`, {
			method: 'PUT',
			body: JSON.stringify({ idBanco: 74, responsavel: 'RLF', dataContrato: '2026-10-30', valor: 150000, numeroContrato: 'ST ROTATIVO 30 OUT 26', modalidade: 'ROTATIVO' }),
		});
		expect(res.status).toBe(200);
		expect(await linha(idRotativo)).toEqual({ valorLiberado: null, idContaCorrente: SANTANDER });
	});

	it('Fluxo: novo in October, paid on 03/11 in its account (not on 30/10); the renegotiation counts only its valor liberado', async () => {
		const todas = await fluxo([SANTANDER, BB]);
		expect(todas[9]).toMatchObject({ pagos: 0, novos: 150000 });
		expect(todas[10]).toMatchObject({ pagos: 151234.56, novos: 40000 });
		expect((await fluxo([BB]))[10].pagos).toBe(1234.56);
		expect((await fluxo([SANTANDER]))[10].pagos).toBe(150000);
	});

	it('Pagos detail: the PIX of 30/10 is not a payment; the payoff shows in SANTANDER RLF on 03/11', async () => {
		expect(await detalhe<Linha[]>('pagosBanco', 9, [SANTANDER, BB])).toEqual([]);
		const nov = await detalhe<Linha[]>('pagosBanco', 10, [SANTANDER, BB]);
		expect(nov.map((l) => [l.data.slice(0, 10), l.conta, l.valor, l.descricao])).toEqual([
			['2026-11-03', 'SANTANDER RLF', 150000, 'Liquidação do cheque especial · contrato ST ROTATIVO 30 OUT 26'],
			['2026-11-20', 'BB GFS', 1234.56, 'PARCELA OUTRO CONTRATO'],
		]);
		expect(await detalhe<Linha[]>('pagosBanco', 10, [BB])).toHaveLength(1);
	});

	it('Novos detail: the cheque especial in its account; the renegotiation with its valor liberado', async () => {
		const out = await detalhe<Contrato[]>('contratados', 9, [SANTANDER, BB]);
		expect(out).toEqual([expect.objectContaining({ numeroContrato: 'ST ROTATIVO 30 OUT 26', contas: ['SANTANDER RLF'] })]);
		const nov = await detalhe<Contrato[]>('contratados', 10, [SANTANDER, BB]);
		expect(nov).toEqual([expect.objectContaining({ numeroContrato: 'BB 223711930', modalidade: 'RENEGOCIACAO', valorLiberado: 40000, valorTotal: 630000 })]);
	});

	it('a renegotiation without valor liberado leaves the Novos again', async () => {
		await db.prepare(`UPDATE Financiamento SET valorLiberado = NULL WHERE id = ?`).bind(idReneg).run();
		expect((await fluxo([SANTANDER, BB]))[10].novos).toBe(0);
		expect(await detalhe<Contrato[]>('contratados', 10, [SANTANDER, BB])).toEqual([]);
	});
});
