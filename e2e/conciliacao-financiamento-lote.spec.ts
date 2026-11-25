// Conciliação: several bank lines linked to ONE financing contract (asked by the client on 25/11/2026 —
// a loan that came in more than one credit used to be registered as one contract per credit).
import { test, expect, type Page } from '@playwright/test';
import { installConciliacaoMocks } from './helpers/conciliacaoApiMock';

const CREDITOS = [
	{ id: 1, historico: 'TED RECEBIDA - TAIR PRIMEIRA', valor: 192480 },
	{ id: 2, historico: 'TED RECEBIDA - TAIR SEGUNDA', valor: 258714 },
];
const CONTRATO = {
	id: 9,
	numeroContrato: 'TAIR-2026',
	responsavel: 'GFS',
	modalidade: 'PARTICULAR',
	valor: 500000,
	dataContrato: '2026-10-26',
	idPessoa: 7,
	idBanco: null,
	parcelasList: [],
};

async function abrirLoteEmFinanciamento(page: Page) {
	await page.goto('/financeiro/conciliacao-bancaria', { waitUntil: 'networkidle' });
	for (const c of CREDITOS) await page.locator('tr', { hasText: c.historico }).locator('input[type="checkbox"]').first().check();
	await page.getByRole('button', { name: 'Conciliar 2 Movimento(s)' }).click();
	await page.getByRole('button', { name: 'Financiamento', exact: true }).click();
	await expect(page.getByText('Os 2 lançamentos selecionados serão vinculados ao mesmo contrato.')).toBeVisible();
}

test('dois créditos selecionados são vinculados ao mesmo contrato já cadastrado', async ({ page }) => {
	const api = await installConciliacaoMocks(page, { movimentos: CREDITOS, financiamentos: [CONTRATO] });
	await abrirLoteEmFinanciamento(page);
	await page.getByPlaceholder('Buscar por responsável, credor ou contrato').fill('TAIR');
	await page.locator('li', { hasText: 'TAIR-2026' }).click();
	await page.getByRole('button', { name: /Salvar classificação/ }).click();
	await expect.poll(() => api.puts.length).toBe(2);
	expect(api.puts.map((p) => [p.id, p.body.modalidadeMovimento, p.body.idFinanciamento])).toEqual([
		[1, 'financiamento', 9],
		[2, 'financiamento', 9],
	]);
});

test('contrato novo aberto a partir de vários créditos começa com a soma deles', async ({ page }) => {
	await installConciliacaoMocks(page, { movimentos: CREDITOS });
	await abrirLoteEmFinanciamento(page);
	await page.getByTitle('Novo Financiamento').click();
	await expect(page.getByRole('heading', { name: /Novo Financiamento/i })).toBeVisible();
	const campos = await page
		.locator('.ReactModal__Content')
		.last()
		.locator('input')
		.evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
	expect(campos.some((v) => v.includes('451.194,00'))).toBe(true);
	expect(campos).toContain('2026-11-10');
});
