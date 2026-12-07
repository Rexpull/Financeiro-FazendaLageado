/**
 * Saldo inicial of the Fluxo de Caixa (global, all accounts), informed by the user for any month
 * (asked by the client on 02/12/2026: "saldo global… com a possibilidade de editar"). The other months carry the
 * previous month's saldo final (utils/fluxoResumo.saldosDoAno).
 * Same DDL as migration_fluxo_saldo_inicial.sql (idempotent, created on first use like the Caixa tables).
 */
const DDL = `CREATE TABLE IF NOT EXISTS fluxoSaldoInicial (
	ano INTEGER NOT NULL,
	mes INTEGER NOT NULL CHECK(mes BETWEEN 1 AND 12),
	valor REAL NOT NULL,
	atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (ano, mes)
)`;

export class FluxoSaldoRepository {
	private pronto: Promise<void> | null = null;

	constructor(private db: D1Database) {}

	private ensureTable(): Promise<void> {
		if (!this.pronto) {
			this.pronto = this.db
				.prepare(DDL)
				.run()
				.then(() => undefined)
				.catch((err) => {
					this.pronto = null;
					throw err;
				});
		}
		return this.pronto;
	}

	/** Every informed saldo, by 'YYYY-MM'. */
	async listar(): Promise<Record<string, number>> {
		await this.ensureTable();
		const { results } = await this.db.prepare(`SELECT ano, mes, valor FROM fluxoSaldoInicial`).all<{ ano: number; mes: number; valor: number }>();
		const out: Record<string, number> = {};
		for (const r of results) out[`${r.ano}-${String(r.mes).padStart(2, '0')}`] = Number(r.valor);
		return out;
	}

	/** valor null removes the informed saldo (the month goes back to carrying the previous one). */
	async salvar(ano: number, mes: number, valor: number | null): Promise<void> {
		await this.ensureTable();
		if (valor == null) {
			await this.db.prepare(`DELETE FROM fluxoSaldoInicial WHERE ano = ? AND mes = ?`).bind(ano, mes).run();
			return;
		}
		await this.db
			.prepare(
				`INSERT INTO fluxoSaldoInicial (ano, mes, valor, atualizado_em) VALUES (?, ?, ?, CURRENT_TIMESTAMP)
				 ON CONFLICT(ano, mes) DO UPDATE SET valor = excluded.valor, atualizado_em = CURRENT_TIMESTAMP`,
			)
			.bind(ano, mes, valor)
			.run();
	}
}
