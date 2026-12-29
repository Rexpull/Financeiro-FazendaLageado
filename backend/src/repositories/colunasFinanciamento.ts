import type { D1Database } from '@cloudflare/workers-types';

const COLUNAS: Array<[nome: string, ddl: string]> = [
	['valorLiberado', `ALTER TABLE Financiamento ADD COLUMN valorLiberado REAL`],
	['idContaCorrente', `ALTER TABLE Financiamento ADD COLUMN idContaCorrente INTEGER`],
];

/**
 * Columns of 23/12/2026 (utils/financiamentoNovo): valorLiberado (renegotiation) and idContaCorrente (cheque
 * especial). Every query that reads them calls this first (one PRAGMA, like garantirSchemaRenegociacao).
 */
export async function garantirColunasFluxoFinanciamento(db: D1Database): Promise<void> {
	const { results } = await db.prepare(`PRAGMA table_info(Financiamento)`).all<{ name: string }>();
	const existentes = new Set((results ?? []).map((r) => r.name));
	for (const [nome, ddl] of COLUNAS) {
		if (existentes.has(nome)) continue;
		try {
			await db.prepare(ddl).run();
		} catch (error) {
			// two requests at once: the other one added it
			if (!(error instanceof Error && /duplicate column/i.test(error.message))) throw error;
		}
	}
}
