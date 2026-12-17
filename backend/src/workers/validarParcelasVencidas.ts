/**
 * Cron: keeps the status of open parcelas in line with their due date.
 * - past due (not Liquidado) → Vencido;
 * - Vencido whose due date is today or later (the date was moved to the future) → back to Aberto.
 * Each UPDATE touches only `status` of non-liquidated rows, so it cannot overwrite a liquidação made
 * while the job runs, and both go in one db.batch (D1's per-invocation query limit).
 * Dates are compared as UTC calendar days (the job runs at 06:00 UTC, same day in São Paulo).
 */
export const SQL_MARCAR_VENCIDAS = `
            UPDATE parcelaFinanciamento
            SET status = 'Vencido'
            WHERE status NOT IN ('Liquidado', 'Vencido')
              AND date(dt_vencimento) < date('now')`;

export const SQL_REABRIR_A_VENCER = `
            UPDATE parcelaFinanciamento
            SET status = 'Aberto'
            WHERE status = 'Vencido'
              AND date(dt_vencimento) >= date('now')`;

export async function validarParcelasVencidas(db: D1Database) {
    try {
        const [vencidas, reabertas] = await db.batch([db.prepare(SQL_MARCAR_VENCIDAS), db.prepare(SQL_REABRIR_A_VENCER)]);

        console.log(
            `Validação de parcelas vencidas concluída em ${new Date().toISOString()}: ` +
                `${vencidas.meta.changes} parcela(s) marcada(s) como Vencido, ${reabertas.meta.changes} voltaram para Aberto`,
        );
    } catch (error) {
        console.error('Erro ao validar parcelas vencidas:', error);
        throw error;
    }
}
