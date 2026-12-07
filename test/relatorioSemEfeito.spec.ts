// Integration: GET /api/relatorio/sem-efeito (asked by the client on 02/12/2026) lists the lines classified as
// "movimentação sem efeito" in the period, each with its group (internas / aplicações / estornos / outros).
import { SELF, env } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import schemaSql from './fixtures/schema.sql?raw';

const BASE = 'https://worker.test';
const db = (env as unknown as { DB: D1Database }).DB;

type Linha = { id: number; conta: string; bancoCodigo: string | null; valor: number; grupo: string };

beforeAll(async () => {
	for (const sql of schemaSql.split(/;\s*\n/).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
		await db.prepare(sql).run();
	}
	await db.prepare(`INSERT INTO banco (id, nome, codigo) VALUES (1, 'BB', '001'), (2, 'Santander', '033')`).run();
	await db.prepare(`INSERT INTO contaCorrente (id, tipo, idBanco, responsavel) VALUES (24, 'contaCorrente', 1, 'BB GFS'), (53, 'contaCorrente', 2, 'SANTANDER RLF')`).run();
	await db
		.prepare(
			`INSERT INTO planoContas (id, nivel, hierarquia, descricao, tipo, idReferente) VALUES
			 (10, 3, '002.001.001', 'Ração', 'custeio', NULL),
			 (171, 3, '003.001.001', 'Transferência entre contas', 'custeio', NULL),
			 (233, 3, '003.001.002', 'Aplicação/Resgate de Fundos', 'custeio', NULL),
			 (309, 3, '003.001.003', 'Estornos movimentação interna', 'custeio', NULL)`,
		)
		.run();
	await db
		.prepare(
			`INSERT INTO parametros (id, idPlanoTransferenciaEntreContas, idPlanoAplicacaoResgateInvestimentos, idPlanoEstornos) VALUES (1, 171, 233, 309)`,
		)
		.run();
	await db
		.prepare(
			`INSERT INTO MovimentoBancario (id, dtMovimento, historico, idContaCorrente, valor, saldo, identificador_ofx, tipoMovimento, modalidadeMovimento, idPlanoContas) VALUES
			 (1, '2026-11-03T00:00:00.000Z', 'Pix enviado Ronaldo', 24, -145000, 0, 'A1', 'D', 'transferencia', 171),
			 (2, '2026-11-03T00:00:00.000Z', 'PIX RECEBIDO RONALDO', 53, 145000, 0, 'A2', 'C', 'financiamento', NULL),
			 (3, '2026-11-10T00:00:00.000Z', 'APLICACAO FUNDO', 24, -50000, 0, 'A3', 'D', 'transferencia', 233),
			 (4, '2026-11-20T00:00:00.000Z', 'RESGATE FUNDO', 24, 20000.5, 0, 'A4', 'C', 'transferencia', 233),
			 (5, '2026-11-18T00:00:00.000Z', 'Premio de Opcao', 24, -6496.7, 0, 'A5', 'D', 'transferencia', 309),
			 (6, '2026-11-30T00:00:00.000Z', 'SEM PLANO', 53, -4000, 0, 'A6', 'D', 'transferencia', NULL),
			 (7, '2026-12-01T00:00:00.000Z', 'DEZEMBRO', 24, -1, 0, 'A7', 'D', 'transferencia', 171),
			 (8, '2026-11-05T00:00:00.000Z', 'RACAO', 24, -900, 0, 'A8', 'D', 'padrao', 10)`,
		)
		.run();
});

const buscar = (q: string) => SELF.fetch(`${BASE}/api/relatorio/sem-efeito?${q}`);

describe('relatório de movimentações sem efeito', () => {
	it('only transferência lines of the period, each in its group, with account and bank code', async () => {
		const res = await buscar('dataInicio=2026-11-01&dataFim=2026-11-30');
		expect(res.status).toBe(200);
		const linhas = (await res.json()) as Linha[];
		expect(linhas.map((l) => [l.id, l.grupo])).toEqual([
			[1, 'internas'],
			[3, 'aplicacoes'],
			[5, 'estornos'],
			[4, 'aplicacoes'],
			[6, 'outros'],
		]);
		expect(linhas[0]).toMatchObject({ conta: 'BB GFS', bancoCodigo: '001', valor: -145000 });
		// last day of the month included, next month and other modalities out
		expect(linhas.some((l) => l.id === 7 || l.id === 8 || l.id === 2)).toBe(false);
	});

	it('filters by account', async () => {
		const linhas = (await (await buscar('dataInicio=2026-11-01&dataFim=2026-11-30&contaId=53')).json()) as Linha[];
		expect(linhas.map((l) => l.id)).toEqual([6]);
	});

	it('refuses a missing or inverted period', async () => {
		expect((await buscar('dataInicio=2026-11-01')).status).toBe(400);
		expect((await buscar('dataInicio=2026-12-01&dataFim=2026-11-01')).status).toBe(400);
		expect((await buscar('dataInicio=01/11/2026&dataFim=30/11/2026')).status).toBe(400);
	});
});
