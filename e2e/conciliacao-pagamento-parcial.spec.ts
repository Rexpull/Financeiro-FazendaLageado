// Conciliação › Financiamento › "Liquidar parcela" with a debit smaller than the parcela (asked by the
// client on 25/11/2026): the screen asks if it is a partial payment; yes = the server splits the parcela.
import { test, expect, type Page } from '@playwright/test';
import { installConciliacaoMocks } from './helpers/conciliacaoApiMock';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';
const DEBITO = { id: 1, historico: 'DEBITO PARCELA SICREDI', valor: -6000.05 };
const PARCELA = { id: 10, idFinanciamento: 9, numParcela: 1, valor: 10000.1, status: 'Aberto', dt_vencimento: '2026-12-10', dt_lancamento: '2026-01-10', dt_liquidacao: null, idMovimentoBancario: null };
const CONTRATO = { id: 9, numeroContrato: 'SI-1', responsavel: 'JPT', modalidade: 'CUSTEIO', valor: 30000, dataContrato: '2026-01-10', idBanco: 1, idPessoa: null, parcelasList: [PARCELA] };

async function abrirLiquidacao(page: Page) {
	const chamadas: Array<{ url: string; method: string; body: unknown }> = [];
	await installConciliacaoMocks(page, { movimentos: [DEBITO], financiamentos: [CONTRATO] });
	// installed after the helper: Playwright tries the last route first
	await page.route(`${MOCK_ORIGIN}/api/parcelaFinanciamento/**`, async (route) => {
		const req = route.request();
		chamadas.push({ url: new URL(req.url()).pathname, method: req.method(), body: req.postDataJSON() });
		const corpo = req.url().endsWith('/pagamento-parcial') ? { idParcelaPaga: 10, idParcelaRestante: 11, valorPago: 6000.05, valorRestante: 4000.05 } : { message: 'ok' };
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
	});
	await page.goto('/financeiro/conciliacao-bancaria', { waitUntil: 'networkidle' });
	await page.locator('tr', { hasText: DEBITO.historico }).first().locator('td').nth(3).click();
	await page.getByRole('button', { name: 'Financiamento', exact: true }).click();
	await page.getByPlaceholder('Buscar por responsável, credor ou contrato').fill('SI-1');
	await page.locator('li', { hasText: 'SI-1' }).click();
	await page.getByTitle('Liquidar parcela').click();
	await page.getByPlaceholder(/R\$ 0,00/).fill('6000,05');
	return chamadas;
}

test('débito menor que a parcela: pergunta e, como parcial, divide a parcela no servidor', async ({ page }) => {
	const chamadas = await abrirLiquidacao(page);
	await expect(page.getByText('O valor é menor que a parcela. É pagamento parcial?')).toBeVisible();
	await expect(page.getByText(/os R\$\s4\.000,05 que faltam continuam em aberto/)).toBeVisible();
	await expect(page.getByRole('radio', { name: /Sim, vem outro débito/ })).toBeChecked();
	await page.getByRole('button', { name: 'Liquidar', exact: true }).click();

	await expect.poll(() => chamadas.length).toBeGreaterThan(0);
	expect(chamadas[0]).toEqual({
		url: '/api/parcelaFinanciamento/10/pagamento-parcial',
		method: 'POST',
		body: { valorPago: 6000.05, dt_liquidacao: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), idMovimentoBancario: 1 },
	});
	await expect(page.getByText(/Pagamento parcial registrado: R\$\s6\.000,05\. Ficam R\$\s4\.000,05 em aberto na parcela 1\./)).toBeVisible();
});

test('débito menor que a parcela, mas quitada com desconto: liquida a parcela inteira com o valor pago', async ({ page }) => {
	const chamadas = await abrirLiquidacao(page);
	await page.getByRole('radio', { name: /Não, a parcela foi quitada com este valor/ }).check();
	await page.getByRole('button', { name: 'Liquidar', exact: true }).click();
	await expect.poll(() => chamadas.length).toBeGreaterThan(0);
	expect(chamadas[0]).toMatchObject({ url: '/api/parcelaFinanciamento/10', method: 'PUT', body: { id: 10, valor: 6000.05, status: 'Liquidado', idMovimentoBancario: 1 } });
});

test('valor igual à parcela: liquida como sempre, sem perguntar', async ({ page }) => {
	const chamadas = await abrirLiquidacao(page);
	await page.getByPlaceholder(/R\$ 0,00/).fill('10000,10');
	await expect(page.getByText('O valor é menor que a parcela. É pagamento parcial?')).toHaveCount(0);
	await page.getByRole('button', { name: 'Liquidar', exact: true }).click();
	await expect.poll(() => chamadas.length).toBeGreaterThan(0);
	expect(chamadas[0]).toMatchObject({ url: '/api/parcelaFinanciamento/10', method: 'PUT', body: { valor: 10000.1, status: 'Liquidado' } });
});
