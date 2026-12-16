// Conciliação › Financiamento: several bank lines on one contract (client video of 30/11/2026). The contract of a debit
// could not be changed, there was no way to find "o outro débito" from the modal, and one parcela could not be
// liquidated by several debits at once.
import { test, expect, type Page } from '@playwright/test';
import { installConciliacaoMocks } from './helpers/conciliacaoApiMock';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';
const PIX_100 = { id: 1, historico: 'PIX ENVIADO GERALDO 100', valor: -100000, dia: '2026-10-30', modalidadeMovimento: 'financiamento', idFinanciamento: 206 };
const PIX_50 = { id: 2, historico: 'PIX ENVIADO GERALDO 50', valor: -50000, dia: '2026-10-30' };
const RECEBIDO = { id: 3, historico: 'PIX RECEBIDO RONALDO', valor: 145000, dia: '2026-11-03' };
const TARIFA = { id: 4, historico: 'TARIFA PACOTE', valor: -10, dia: '2026-11-05', idPlanoContas: 10, idCentroCustos: 50 };
const PARCELA = { id: 800, idFinanciamento: 206, numParcela: 1, valor: 150000, status: 'Aberto', dt_vencimento: '2026-11-10', dt_lancamento: '2026-10-30', dt_liquidacao: null, idMovimentoBancario: null };
const CONTRATO = { id: 206, numeroContrato: 'ST ROTATIVO 30 OUT 26', responsavel: 'RLF', modalidade: 'ROTATIVO', valor: 150000, dataContrato: '2026-10-30', idBanco: 1, idPessoa: null, parcelasList: [PARCELA] };
const OUTRO = { id: 9, numeroContrato: 'SI-9', responsavel: 'JPT', modalidade: 'CUSTEIO', valor: 1000, dataContrato: '2026-01-10', idBanco: 1, idPessoa: null, parcelasList: [] };

async function abrir(page: Page, linha = PIX_100.historico) {
	const chamadas: Array<{ url: string; method: string; body: unknown }> = [];
	const api = await installConciliacaoMocks(page, { movimentos: [PIX_100, PIX_50, RECEBIDO, TARIFA], financiamentos: [CONTRATO, OUTRO] });
	await page.route(`${MOCK_ORIGIN}/api/parcelaFinanciamento/**`, async (route) => {
		const req = route.request();
		const url = new URL(req.url()).pathname;
		chamadas.push({ url, method: req.method(), body: req.postDataJSON() });
		const corpo = url.endsWith('/pagamento-varios-debitos')
			? { partes: [{ valor: 50000, idMovimentoBancario: 2, idParcela: 800 }, { valor: 100000, idMovimentoBancario: 1, idParcela: 801 }], idParcelaRestante: null, valorRestante: null }
			: url.endsWith('/pagamento-parcial')
				? { idParcelaPaga: 800, idParcelaRestante: 801, valorPago: 50000, valorRestante: 100000 }
				: { message: 'ok' };
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
	});
	await page.goto('/financeiro/conciliacao-bancaria', { waitUntil: 'networkidle' });
	await page.locator('tr', { hasText: linha }).first().locator('td').nth(3).click();
	await expect(page.getByRole('heading', { name: 'Classificar lançamento' })).toBeVisible();
	return { chamadas, api };
}

const busca = (page: Page) => page.getByPlaceholder('Buscar por responsável, credor ou contrato');

test('débito já ligado a um contrato: dá para trocar o contrato (antes o campo ficava travado)', async ({ page }) => {
	await abrir(page);
	await expect(busca(page)).toHaveValue(/ST ROTATIVO 30 OUT 26/);
	await expect(busca(page)).toBeDisabled();
	await page.getByRole('button', { name: 'Trocar ou desvincular o contrato' }).click();
	await expect(busca(page)).toBeEnabled();
	await busca(page).fill('SI-9');
	await page.locator('li', { hasText: 'SI-9' }).click();
	await expect(busca(page)).toHaveValue(/SI-9/);
});

test('"Adicionar outros lançamentos": acha o outro débito e salva os dois no mesmo contrato', async ({ page }) => {
	const { api } = await abrir(page);
	const painel = page.getByTestId('lancamentos-do-contrato');
	await expect(painel).toContainText('(este lançamento)');
	await painel.getByRole('button', { name: 'Adicionar outros lançamentos' }).click();

	const seletor = page.getByRole('dialog', { name: 'Adicionar outros lançamentos ao contrato' });
	await expect(seletor.locator('tr', { hasText: PIX_50.historico })).toContainText('Pendente');
	await expect(seletor.locator('tr', { hasText: TARIFA.historico })).toContainText('Receita/Despesa');
	await expect(seletor.locator('tr', { hasText: PIX_100.historico })).toHaveCount(0); // the line itself is not offered
	// the search narrows the list
	await seletor.getByPlaceholder('ex.: PIX').fill('geraldo');
	await seletor.getByRole('button', { name: 'Buscar' }).click();
	await expect(seletor.locator('tbody tr')).toHaveCount(1);
	await seletor.locator('tr', { hasText: PIX_50.historico }).click();
	await expect(seletor.getByText('1 marcado(s)')).toBeVisible();
	await seletor.getByRole('button', { name: 'Adicionar', exact: true }).click();

	await expect(painel).toContainText(PIX_50.historico);
	await expect(painel).toContainText('Ao salvar, os 2 lançamentos ficam ligados ao contrato.');
	await page.getByRole('button', { name: 'Salvar classificação' }).click();

	await expect.poll(() => api.puts.map((p) => p.id).sort()).toEqual([1, 2]);
	// the save sends only what changed: the 50.000 PIX moves to the contract, the 100.000 one was already there
	expect(api.puts.find((p) => p.id === 2)!.body).toMatchObject({ modalidadeMovimento: 'financiamento', idFinanciamento: 206 });
	expect(api.puts.find((p) => p.id === 1)!.body).toMatchObject({ modalidadeMovimento: 'financiamento' });
	expect(api.puts.find((p) => p.id === 1)!.body.idFinanciamento ?? 206).toBe(206);
});

test('uma parcela liquidada pelos dois débitos de uma vez (100.000 + 50.000 = 150.000)', async ({ page }) => {
	const { chamadas, api } = await abrir(page);
	await page.getByTestId('lancamentos-do-contrato').getByRole('button', { name: 'Adicionar outros lançamentos' }).click();
	const seletor = page.getByRole('dialog', { name: 'Adicionar outros lançamentos ao contrato' });
	await seletor.locator('tr', { hasText: PIX_50.historico }).click();
	await seletor.getByRole('button', { name: 'Adicionar', exact: true }).click();

	await page.getByTitle('Liquidar parcela').click();
	const debitos = page.getByTestId('debitos-da-parcela');
	await expect(debitos).toContainText(PIX_100.historico);
	await expect(debitos).toContainText(PIX_50.historico);
	await expect(debitos).toContainText(/Total dos débitos marcados\s*R\$\s150\.000,00/);
	await expect(page.getByText('O valor é menor que a parcela. É pagamento parcial?')).toHaveCount(0);
	await page.getByRole('button', { name: 'Liquidar', exact: true }).click();

	await expect.poll(() => chamadas.length).toBeGreaterThan(0);
	expect(chamadas[0]).toEqual({
		url: '/api/parcelaFinanciamento/800/pagamento-varios-debitos',
		method: 'POST',
		body: {
			pagamentos: [
				{ valor: 100000, idMovimentoBancario: 1 },
				{ valor: 50000, idMovimentoBancario: 2 },
			],
			dt_liquidacao: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
			quitar: false,
		},
	});
	await expect(page.getByText(/Parcela 1 liquidada com 2 débitos \(R\$\s150\.000,00\)/)).toBeVisible();
	// both debits end up linked to the contract
	await expect.poll(() => api.puts.map((p) => p.id).sort()).toEqual([1, 2]);
});

test('desmarcando um débito, o outro paga só a parte dele e o resto fica em aberto', async ({ page }) => {
	const { chamadas } = await abrir(page);
	await page.getByTestId('lancamentos-do-contrato').getByRole('button', { name: 'Adicionar outros lançamentos' }).click();
	const seletor = page.getByRole('dialog', { name: 'Adicionar outros lançamentos ao contrato' });
	await seletor.locator('tr', { hasText: PIX_50.historico }).click();
	await seletor.getByRole('button', { name: 'Adicionar', exact: true }).click();

	await page.getByTitle('Liquidar parcela').click();
	const debitos = page.getByTestId('debitos-da-parcela');
	await debitos.locator('label', { hasText: PIX_100.historico }).getByRole('checkbox').uncheck();
	await expect(debitos).toContainText(/Total dos débitos marcados\s*R\$\s50\.000,00/);
	await expect(page.getByRole('radio', { name: /Sim, vem outro débito/ })).toBeChecked();
	await page.getByRole('button', { name: 'Liquidar', exact: true }).click();

	await expect.poll(() => chamadas.length).toBeGreaterThan(0);
	expect(chamadas[0]).toMatchObject({ url: '/api/parcelaFinanciamento/800/pagamento-parcial', body: { valorPago: 50000, idMovimentoBancario: 2 } });
});

test('um débito sozinho continua como antes: sem lista de débitos, valor digitado', async ({ page }) => {
	await abrir(page);
	await page.getByTitle('Liquidar parcela').click();
	await expect(page.getByTestId('debitos-da-parcela')).toHaveCount(0);
	await expect(page.getByPlaceholder(/R\$ 0,00/)).toBeVisible();
});

test.describe('revisão de 07/12/2026', () => {
	test('débito que já pagou uma parcela aparece desmarcado e bloqueado na lista', async ({ page }) => {
		const PAGA = { ...PARCELA, id: 799, numParcela: 1, status: 'Liquidado', idMovimentoBancario: 1, dt_liquidacao: '2026-10-30' };
		const ABERTA = { ...PARCELA, id: 800, numParcela: 2 };
		await installConciliacaoMocks(page, { movimentos: [PIX_100, PIX_50, RECEBIDO, TARIFA], financiamentos: [{ ...CONTRATO, parcelasList: [PAGA, ABERTA] }, OUTRO] });
		await page.goto('/financeiro/conciliacao-bancaria', { waitUntil: 'networkidle' });
		await page.locator('tr', { hasText: PIX_100.historico }).first().locator('td').nth(3).click();
		await page.getByTestId('lancamentos-do-contrato').getByRole('button', { name: 'Adicionar outros lançamentos' }).click();
		const seletor = page.getByRole('dialog', { name: 'Adicionar outros lançamentos ao contrato' });
		await seletor.locator('tr', { hasText: PIX_50.historico }).click();
		await seletor.getByRole('button', { name: 'Adicionar', exact: true }).click();
		await page.getByTitle('Liquidar parcela').click();
		const debitos = page.getByTestId('debitos-da-parcela');
		const usado = debitos.locator('label', { hasText: PIX_100.historico });
		await expect(usado).toContainText('(já pagou a parcela 1)');
		await expect(usado.getByRole('checkbox')).toBeDisabled();
		await expect(usado.getByRole('checkbox')).not.toBeChecked();
		await expect(debitos).toContainText(/Total dos débitos marcados\s*R\$\s50\.000,00/);
	});

	test('clique duplo em Liquidar envia uma vez só', async ({ page }) => {
		const { chamadas } = await abrir(page);
		await page.getByTestId('lancamentos-do-contrato').getByRole('button', { name: 'Adicionar outros lançamentos' }).click();
		const seletor = page.getByRole('dialog', { name: 'Adicionar outros lançamentos ao contrato' });
		await seletor.locator('tr', { hasText: PIX_50.historico }).click();
		await seletor.getByRole('button', { name: 'Adicionar', exact: true }).click();
		// slow server: the second click lands while the first request is still running
		await page.route(`${MOCK_ORIGIN}/api/parcelaFinanciamento/**`, async (route) => {
			chamadas.push({ url: new URL(route.request().url()).pathname, method: route.request().method(), body: route.request().postDataJSON() });
			await new Promise((r) => setTimeout(r, 1500));
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ partes: [], idParcelaRestante: null, valorRestante: null }) });
		});
		await page.getByTitle('Liquidar parcela').click();
		await page.getByRole('button', { name: 'Liquidar', exact: true }).click();
		await expect(page.getByRole('button', { name: 'Liquidando…' })).toBeDisabled();
		await page.getByRole('button', { name: 'Liquidando…' }).click({ force: true });
		await page.waitForTimeout(2500);
		expect(chamadas.filter((c) => c.url.endsWith('/pagamento-varios-debitos'))).toHaveLength(1);
	});
});
