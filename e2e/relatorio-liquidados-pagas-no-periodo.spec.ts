// Relatório de financiamentos › Liquidados no período (client's video 11/12/2026): a contract listed in November
// looked unpaid because its next parcela (due 28/11) is overdue. The list now says which parcela was paid in the
// period and when, and the expanded parcelas highlight it. API mocked; the report comes from the server calculation.
import { test, expect, type Page } from '@playwright/test';
import { montarRelatorioFinanciamentos, type ContratoRow, type ParcelaRow } from '../backend/src/utils/relatorioFinanciamentos';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';
const ANO = new Date().getFullYear();

const contrato = (id: number, numeroContrato: string, responsavel: string): ContratoRow => ({
	id,
	numeroContrato,
	responsavel,
	idBanco: 1,
	banco: 'Banco do Brasil',
	modalidade: 'CUSTEIO',
	taxaJurosAnual: 9,
	totalJuros: 0,
	dataContrato: `${ANO}-04-28`,
	valor: 10000,
});
const parcela = (id: number, idFinanciamento: number, numParcela: number, dt_vencimento: string, dt_liquidacao: string | null): ParcelaRow => ({
	id,
	idFinanciamento,
	numParcela,
	valor: 5000,
	status: dt_liquidacao ? 'Liquidado' : 'Vencido',
	dt_vencimento,
	dt_liquidacao,
});

async function instalar(page: Page) {
	const contratos = [contrato(97, '223711669', 'MLF'), contrato(98, '223711690', 'DCC')];
	const parcelas = [
		// parcela 1 due 28/10, paid 06/11; parcela 2 due 28/11, overdue
		parcela(1, 97, 1, `${ANO}-10-28`, `${ANO}-11-06`),
		parcela(2, 97, 2, `${ANO}-11-28`, null),
		parcela(3, 98, 1, `${ANO}-10-28`, `${ANO}-11-06`),
		parcela(4, 98, 2, `${ANO}-11-28`, null),
	];
	await page.addInitScript(() => {
		localStorage.setItem('user', JSON.stringify({ id: 1, nome: 'E2E', email: 'e2e@test.com', foto_perfil: '', token: 'playwright-test-token' }));
	});
	await page.route(`${MOCK_ORIGIN}/**`, async (route) => {
		const url = new URL(route.request().url());
		const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		if (url.pathname === '/api/auth/session') return json({ id: 1 });
		if (url.pathname === '/api/relatorio/financiamentos') {
			const p = url.searchParams;
			return json(
				montarRelatorioFinanciamentos(contratos, parcelas, { ano: Number(p.get('ano')) || ANO, inicio: p.get('inicio') ?? undefined, fim: p.get('fim') ?? undefined }, `${ANO}-12-10`),
			);
		}
		return json([]);
	});
}

test('liquidados de novembro: diz qual parcela foi paga e destaca ela; a vencida não fica em destaque', async ({ page }) => {
	await instalar(page);
	await page.goto('/relatorios/financiamentos');
	await page.getByRole('tab', { name: 'Liquidados' }).click();
	await page.getByRole('combobox', { name: 'Período' }).selectOption({ label: 'Novembro' });

	const linha = page.locator('tbody tr', { hasText: '223711669' });
	await expect(linha.getByTestId('pagas-no-periodo')).toHaveText(`parcela 1 paga em 06/11/${ANO}`);
	await expect(page.locator('tbody tr', { hasText: '223711690' }).getByTestId('pagas-no-periodo')).toHaveText(`parcela 1 paga em 06/11/${ANO}`);

	await page.getByRole('button', { name: 'Ver parcelas do contrato 223711669' }).click();
	await expect(page.getByText(`Em verde: a parcela paga de 01/11/${ANO} a 30/11/${ANO}`)).toBeVisible();
	const destacadas = page.locator('tr[data-paga-no-periodo]');
	await expect(destacadas).toHaveCount(1);
	await expect(destacadas).toContainText(`28/10/${ANO}`);
	await expect(destacadas).toContainText('paga no período');
	const vencida = page.getByRole('row', { name: `2 28/11/${ANO} — Vencido R$ 5.000,00`, exact: true });
	await expect(vencida).toBeVisible();
	await expect(vencida).not.toContainText('paga no período');
});

test('contratos ativos não destacam nada (só a visão de liquidados tem período de pagamento)', async ({ page }) => {
	await instalar(page);
	await page.goto('/relatorios/financiamentos');
	await page.getByRole('tab', { name: 'Ativos' }).click();
	await page.getByRole('button', { name: 'Ver parcelas do contrato 223711669' }).click();
	await expect(page.getByText(`28/10/${ANO}`)).toBeVisible();
	await expect(page.locator('tr[data-paga-no-periodo]')).toHaveCount(0);
	await expect(page.getByTestId('pagas-no-periodo')).toHaveCount(0);
});
