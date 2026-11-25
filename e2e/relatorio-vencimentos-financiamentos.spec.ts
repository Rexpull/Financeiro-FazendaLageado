// Relatório de financiamentos › Compromissos financeiros: the value of a period opens the unpaid parcelas
// one per row, with due date, bank/creditor, interest rate and guarantee, sortable (asked by the client on
// 25/11/2026). The API is mocked; the report itself comes from the real server calculation.
import { test, expect, type Page } from '@playwright/test';
import { montarRelatorioFinanciamentos, type ContratoRow, type ParcelaRow } from '../backend/src/utils/relatorioFinanciamentos';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';

const contrato = (id: number, extra: Partial<ContratoRow>): ContratoRow => ({
	id,
	numeroContrato: `C-${id}`,
	responsavel: 'GFS',
	idBanco: 1,
	banco: 'Sicredi',
	modalidade: 'CUSTEIO',
	taxaJurosAnual: 9,
	totalJuros: 0,
	dataContrato: '2025-01-10',
	valor: 10000,
	...extra,
});
let seq = 0;
const parcela = (idFinanciamento: number, valor: number, dt_vencimento: string, status: ParcelaRow['status'] = 'Aberto'): ParcelaRow => ({
	id: ++seq,
	idFinanciamento,
	numParcela: seq,
	valor,
	status,
	dt_vencimento,
	dt_liquidacao: status === 'Liquidado' ? dt_vencimento : null,
});

async function instalar(page: Page) {
	const ano = new Date().getFullYear();
	const hoje = `${ano}-06-15`;
	const contratos = [
		contrato(1, { numeroContrato: 'SI-100', banco: 'Sicredi', taxaJurosAnual: 8.5, numeroGarantia: '12345' }),
		contrato(2, { numeroContrato: 'Tair', idBanco: null, banco: null, pessoa: 'Tair', responsavel: 'RLF', taxaJurosAnual: null }),
	];
	const parcelas = [
		parcela(1, 1000, `${ano}-12-10`),
		parcela(1, 2000, `${ano}-03-05`, 'Vencido'),
		parcela(1, 9999, `${ano}-02-05`, 'Liquidado'),
		parcela(2, 500, `${ano}-09-20`),
		parcela(2, 700, `${ano + 1}-01-20`),
	];
	await page.addInitScript(() => {
		localStorage.setItem('user', JSON.stringify({ id: 1, nome: 'E2E', email: 'e2e@test.com', foto_perfil: '', token: 'playwright-test-token' }));
	});
	await page.route(`${MOCK_ORIGIN}/**`, async (route) => {
		const url = new URL(route.request().url());
		const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		if (url.pathname === '/api/auth/session') return json({ id: 1 });
		if (url.pathname === '/api/relatorio/financiamentos') {
			const anoPedido = Number(url.searchParams.get('ano')) || ano;
			return json(montarRelatorioFinanciamentos(contratos, parcelas, { ano: anoPedido }, hoje));
		}
		return json([]);
	});
	return { ano };
}

test('compromissos do ano: lista por vencimento com data, banco/credor, taxa e garantia, ordenável', async ({ page }) => {
	const { ano } = await instalar(page);
	await page.goto('/relatorios/financiamentos');
	const mostrar = page.getByRole('button', { name: 'Mostrar gráfico' });
	await expect(mostrar.or(page.getByRole('button', { name: 'Esconder gráfico' })).first()).toBeVisible();
	if (await mostrar.isVisible()) await mostrar.click();
	await page.getByRole('button', { name: new RegExp(`Total de ${ano}`) }).click();

	const modal = page.getByRole('dialog');
	await expect(modal.getByRole('tab', { name: 'Por vencimento' })).toHaveAttribute('aria-selected', 'true');
	await expect(modal.getByRole('columnheader')).toHaveText([/Vencimento/, /Contrato/, /Tomador/, /Banco \/ credor/, /Taxa de juros/, /Garantia/, /Valor/]);

	// the three unpaid parcelas of the year, oldest first; the paid one and next year's are not listed
	const linhas = modal.locator('tbody tr');
	await expect(linhas).toHaveCount(3);
	await expect(linhas.nth(0)).toContainText(`05/03/${ano}`);
	await expect(linhas.nth(0)).toContainText('vencida');
	await expect(linhas.nth(0)).toContainText(/SI-100.*GFS.*Sicredi.*8,5% a\.a\..*R\$\s2\.000,00/s);
	await expect(linhas.nth(1)).toContainText(/20\/09.*Tair.*RLF.*Tair.*—.*—.*R\$\s500,00/s);
	await expect(linhas.nth(2)).toContainText(`10/12/${ano}`);
	await expect(modal.locator('tfoot')).toContainText(/3 parcelas.*R\$\s3\.500,00/s);

	// sorting: biggest value first, then by bank/creditor
	await modal.getByRole('button', { name: /^Valor/ }).click();
	await expect(linhas.nth(0)).toContainText('2.000,00');
	await expect(linhas.nth(2)).toContainText('500,00');
	await modal.getByRole('button', { name: /^Banco \/ credor/ }).click();
	await expect(linhas.nth(2)).toContainText('Tair');

	// the list by contract is still there
	await modal.getByRole('tab', { name: 'Por contrato' }).click();
	await expect(modal.getByRole('button', { name: /parcelas do contrato SI-100/ })).toBeVisible();
});
