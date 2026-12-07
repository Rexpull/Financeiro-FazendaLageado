-- Saldo inicial of the Fluxo de Caixa (global, all accounts), informed by the user for any month (client, 02/12/2026).
-- The worker also creates it on first use (FluxoSaldoRepository); this file keeps the DDL on record.
CREATE TABLE IF NOT EXISTS fluxoSaldoInicial (
	ano INTEGER NOT NULL,
	mes INTEGER NOT NULL CHECK(mes BETWEEN 1 AND 12),
	valor REAL NOT NULL,
	atualizado_em TEXT DEFAULT CURRENT_TIMESTAMP,
	PRIMARY KEY (ano, mes)
);
