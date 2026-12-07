/** Month search of the "Movimentações sem efeito" report: 'YYYY-MM' ↔ first and last day. */

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function mesAtualISO(hoje: Date = new Date()): string {
	return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
}

/** 'YYYY-MM' → { inicio: 'YYYY-MM-01', fim: last day }, or null for anything else. */
export function intervaloDoMes(mes: string): { inicio: string; fim: string } | null {
	const m = /^(\d{4})-(\d{2})$/.exec(mes ?? '');
	if (!m) return null;
	const ano = Number(m[1]);
	const n = Number(m[2]);
	if (n < 1 || n > 12) return null;
	const ultimo = new Date(Date.UTC(ano, n, 0)).getUTCDate();
	return { inicio: `${m[1]}-${m[2]}-01`, fim: `${m[1]}-${m[2]}-${String(ultimo).padStart(2, '0')}` };
}

/** 'YYYY-MM' → "novembro de 2026". */
export function rotuloMes(mes: string): string {
	const m = /^(\d{4})-(\d{2})$/.exec(mes ?? '');
	return m ? `${MESES[Number(m[2]) - 1] ?? m[2]} de ${m[1]}` : mes;
}
