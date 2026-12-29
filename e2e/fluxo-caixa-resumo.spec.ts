// Relatórios › Fluxo de Caixa in the client's drawing (02/12/2026): saldo inicial → operacional → investimentos →
// financiamentos → saldo final, margins over revenue, values with detail, editable saldo inicial. API mocked; the
// month numbers are the client's example (in R$).
import { test, expect, type Page } from '@playwright/test';
import { saldosDoAno, resumoMesFluxo } from '../backend/src/utils/fluxoResumo';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';
const ANO = new Date().getFullYear();

const NOV = {
	receitas: { 60: 4000, 61: 1000 },
	despesas: { '1000': { descricao: 'Custeio', filhos: { 42: 3000 } }, '2000': { descricao: 'Investimentos', filhos: { 50: 800 } } },
	financiamentos: { pagos: {}, contratados: { b_1: { valor: 900, descricao: 'BB' } }, pagosBanco: 1500, creditosBanco: 900 },
};
const DEZ = {
	receitas: { 60: 4000 },
	despesas: { '1000': { descricao: 'Custeio', filhos: { 42: 2800 } }, '2000': { descricao: 'Investimentos', filhos: { 50: 400 } } },
	financiamentos: { pagos: {}, contratados: { b_1: { valor: 200, descricao: 'BB' } }, pagosBanco: 700, creditosBanco: 0 },
};
const vazio = { receitas: {}, despesas: {}, financiamentos: { pagos: {}, contratados: {}, pagosBanco: 0, creditosBanco: 0 } };
const MESES = Array.from({ length: 12 }, (_, i) => (ANO === 2026 ? (i === 10 ? NOV : i === 11 ? DEZ : vazio) : vazio));

async function instalar(page: Page, contas = [{ id: 24, responsavel: 'BB GFS', bancoNome: 'BB' }, { id: 53, responsavel: 'SANTANDER RLF', bancoNome: 'Santander' }]) {
	let informados: Record<string, number> = { [`${ANO}-11`]: 500 };
	const puts: Array<{ mes: string; valor: number | null }> = [];
	const detalhes: string[] = [];
	await page.addInitScript(() => {
		localStorage.setItem('user', JSON.stringify({ id: 1, nome: 'E2E', email: 'e2e@test.com', foto_perfil: '', token: 'playwright-test-token' }));
	});
	await page.route(`${MOCK_ORIGIN}/**`, async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		const json = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
		if (url.pathname === '/api/auth/session') return json({ id: 1 });
		if (url.pathname === '/api/contas') return json(contas);
		if (url.pathname === '/api/centro-custos')
			return json([
				{ id: 42, descricao: 'Leite - Produção', tipo: 'CUSTEIO' },
				{ id: 50, descricao: 'Máquinas', tipo: 'INVESTIMENTO' },
				{ id: 60, descricao: 'Venda de leite', tipo: 'CUSTEIO' },
				{ id: 61, descricao: 'Venda de gado', tipo: 'CUSTEIO' },
			]);
		if (url.pathname === '/api/fluxoCaixa' || url.pathname === '/api/fluxoCaixa/anoAnterior') return json({ dadosMensais: MESES, parcelasVincendasAnuais: {} });
		if (url.pathname === '/api/fluxoCaixa/saldos') {
			// another year answers late, with a saldo that must never show up on the current year
			if (url.searchParams.get('ano') !== String(ANO)) {
				await new Promise((r) => setTimeout(r, 2500));
				return json({ saldos: Array.from({ length: 12 }, (_, i) => ({ mes: `x-${i}`, saldoInicial: 999999, saldoFinal: 999999, informado: true })), informados: {} });
			}
			const geracao = Object.fromEntries(MESES.map((m, i) => [`${ANO}-${String(i + 1).padStart(2, '0')}`, resumoMesFluxo(m).geracao]));
			return json({ saldos: saldosDoAno(ANO, geracao, informados), informados });
		}
		if (url.pathname === '/api/fluxoCaixa/saldo-inicial') {
			const body = req.postDataJSON() as { mes: string; valor: number | null };
			puts.push(body);
			informados = { ...informados };
			if (body.valor == null) delete informados[body.mes];
			else informados[body.mes] = body.valor;
			return json(body);
		}
		if (url.pathname === '/api/fluxoCaixa/detalhar') {
			detalhes.push(url.search);
			const sub = url.searchParams.get('subtipo');
			if (sub === 'pagosBanco') return json([{ id: 4, data: `${ANO}-11-10T00:00:00.000Z`, descricao: 'Parcela Sicredi · contrato ST-7', valor: 1500, conta: 'BB GFS' }]);
			if (sub === 'contratados')
				return json([{ id: 7, numeroContrato: 'ST-7', valorTotal: 900, credor: 'BB', tomador: 'RLF', dataContrato: `${ANO}-11-05`, contas: ['SANTANDER RLF'], parcelas: [{ id: 70, numParcela: 1, valor: 1035, dt_vencimento: `${ANO + 1}-01-10`, status: 'Aberto' }] }]);
			return json([{ id: 1, data: `${ANO}-11-02T00:00:00.000Z`, descricao: 'Venda de leite', valor: 4000, conta: 'BB GFS' }]);
		}
		return json([]);
	});
	return { puts, detalhes };
}

const linhaMes = (page: Page, mes: string) => page.getByTestId('fluxo-resumo').locator('tr', { has: page.locator(`th:text-is("${mes}/${ANO}")`) });

test.describe('Fluxo de Caixa: novo visual', () => {
	test.skip(ANO !== 2026, 'example data is for Nov/Dec 2026 (início do controle Oct/2026)');

	test('três blocos com margens sobre a receita e saldo levado de um mês para o outro', async ({ page }) => {
		await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		await expect(page.getByRole('button', { name: 'Fluxo do mês' })).toBeVisible();
		const nov = linhaMes(page, 'Nov');
		await expect(nov).toContainText('informado');
		await expect(nov.locator('td').nth(0)).toContainText('500');
		await expect(nov.locator('td').nth(4)).toHaveText('40,0%');
		await expect(nov.locator('td').nth(7)).toHaveText('24,0%');
		await expect(nov.locator('td').nth(8)).toHaveText('1.500');
		await expect(nov.locator('td').nth(9)).toHaveText('900');
		await expect(nov.locator('td').nth(10)).toHaveText('600'); // saldo de financiamentos = 1.500 − 900
		await expect(nov.locator('td').nth(11)).toHaveText('1.100'); // 500 + 1.200 − 600
		const dez = linhaMes(page, 'Dez');
		await expect(dez.locator('td').nth(0)).toContainText('1.100');
		await expect(dez.locator('td').nth(10)).toHaveText('500'); // 700 − 200, not the geração (300)
		await expect(dez.locator('td').nth(11)).toHaveText('1.400'); // 1.100 + 800 − 500
		await expect(nov.locator('td')).toHaveCount(12);
		// months before the início do controle (Oct/2026) are not listed
		await expect(linhaMes(page, 'Jan')).toHaveCount(0);
		await expect(page.getByText(`O controle começa em Out/${ANO}.`)).toBeVisible();

		// yearly row: saldo inicial of the first month, saldo final of the last
		const acumulado = page.getByTestId('fluxo-resumo').locator('tr', { hasText: `Acumulado ${ANO}` });
		await expect(acumulado.locator('td').nth(0)).toHaveText('500');
		await expect(acumulado.locator('td').nth(10)).toHaveText('1.100'); // 2.200 − 1.100
		await expect(acumulado.locator('td').nth(11)).toHaveText('1.400');
		await expect(acumulado.locator('td')).toHaveCount(12);

		// evolution cards: last month of the year
		const evolucao = page.getByTestId('evolucao');
		await expect(evolucao).toContainText('R$ 1.100,00');
		await expect(evolucao).toContainText('R$ 1.400,00');
		await page.getByRole('button', { name: 'Mês anterior' }).click();
		await expect(evolucao).toContainText('R$ 500,00');
		await expect(page.getByText(`Transportado para Dez/${ANO} como saldo inicial.`)).toBeVisible();
	});

	test('vídeo 11/12/2026: financiamentos só com pagos, novos e saldo (sem margem)', async ({ page }) => {
		await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		const tabela = page.getByTestId('fluxo-resumo');
		await expect(tabela.locator('thead th', { hasText: 'Financiamentos' })).toHaveAttribute('colspan', '3');
		await expect(tabela.locator('thead th[title^="Pagos − novos"]')).toHaveText('Saldo');
		// only the operacional and investimentos margins remain
		await expect(tabela.locator('thead th', { hasText: /^Margem$/ })).toHaveCount(2);
		await expect(page.getByTestId('evolucao')).toContainText('financiamentos R$ 500,00 (pagos R$ 700,00 − novos R$ 200,00)');
	});

	test('valores abrem o detalhe: receitas por centro, pagos pelo banco e novos com data e conta', async ({ page }) => {
		const { detalhes } = await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		const nov = linhaMes(page, 'Nov');
		await nov.getByRole('button', { name: /^5\.000$/ }).click();
		const centros = page.getByRole('dialog', { name: `Receitas — Nov/${ANO}` });
		await expect(centros).toContainText('Venda de leite');
		await expect(centros).toContainText('Venda de gado');
		await centros.getByRole('button', { name: 'Venda de leite' }).click();
		await expect.poll(() => detalhes.at(-1)).toContain('planoId=60');
		await page.keyboard.press('Escape');

		await page.goto('/relatorios/fluxo-de-caixa');
		await linhaMes(page, 'Nov').getByRole('button', { name: /^1\.500$/ }).click();
		await expect.poll(() => detalhes.at(-1)).toContain('subtipo=pagosBanco');
		await expect(page.getByText('Parcela Sicredi · contrato ST-7')).toBeVisible();

		await page.goto('/relatorios/fluxo-de-caixa');
		await linhaMes(page, 'Nov').getByRole('button', { name: /^900$/ }).click();
		await expect.poll(() => detalhes.at(-1)).toContain('subtipo=contratados');
		const modal = page.locator('.ReactModal__Content', { hasText: `Financiamentos novos — Nov/${ANO}` });
		await expect(modal.locator('th', { hasText: 'Data da contratação' })).toBeVisible();
		const contrato = modal.locator('tr', { hasText: 'ST-7' });
		await expect(contrato).toContainText(`05/11/${ANO}`);
		await expect(contrato).toContainText('SANTANDER RLF');
		// 19/12/2026: novos count the valor do contrato (900, what came into the bank), not the parcelas (1.035 with juros)
		await expect(modal.locator('th', { hasText: 'No mês' })).toHaveCount(0);
		await expect(modal.locator('th', { hasText: 'Parcelas' })).toBeVisible();
		await expect(contrato.locator('td').last()).toHaveText('900,00');
		await expect(contrato).toContainText('1.035,00');
		await expect(modal).toContainText('Total do mês: R$ 900,00');
	});

	test('detalhe dos novos separa os contratos por conta e a renegociação vale só o crédito liberado (23/12/2026)', async ({ page }) => {
		await instalar(page);
		const parcela = (id: number, valor: number) => ({ id, numParcela: 1, valor, dt_vencimento: `${ANO + 1}-01-10`, status: 'Aberto' });
		await page.route(`${MOCK_ORIGIN}/api/fluxoCaixa/detalhar**`, (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify([
					{ id: 7, numeroContrato: 'ST-7', valorTotal: 800, credor: 'Santander', dataContrato: `${ANO}-11-05`, contas: ['SANTANDER RLF'], parcelas: [parcela(70, 900)] },
					{ id: 8, numeroContrato: 'REN-8', valorTotal: 630000, credor: 'BB', dataContrato: `${ANO}-11-08`, contas: ['BB GFS'], modalidade: 'RENEGOCIACAO', valorLiberado: 100, parcelas: [parcela(80, 740000)] },
				]),
			}),
		);
		await page.goto('/relatorios/fluxo-de-caixa');
		await linhaMes(page, 'Nov').getByRole('button', { name: /^900$/ }).click();
		const modal = page.locator('.ReactModal__Content', { hasText: `Financiamentos novos — Nov/${ANO}` });
		const abas = modal.getByRole('tab');
		await expect(abas).toHaveText(['BB GFS', 'SANTANDER RLF']);
		// first tab: BB GFS, with the renegotiation counting only the 100 liberado em conta
		await expect(modal.locator('tr', { hasText: 'REN-8' })).toContainText('renegociação: só o crédito liberado em conta');
		await expect(modal.locator('tr', { hasText: 'REN-8' }).locator('td').last()).toHaveText('100,00');
		await expect(modal.locator('tr', { hasText: 'ST-7' })).toHaveCount(0);
		await expect(modal).toContainText('Total da conta: R$ 100,00');
		await modal.getByRole('tab', { name: 'SANTANDER RLF' }).click();
		await expect(modal.locator('tr', { hasText: 'ST-7' }).locator('td').last()).toHaveText('800,00');
		await expect(modal.locator('tr', { hasText: 'REN-8' })).toHaveCount(0);
		await expect(modal).toContainText('Total da conta: R$ 800,00');
		await expect(modal).toContainText('Total do mês: R$ 900,00');
	});

	test('o saldo inicial de qualquer mês pode ser editado (inclusive negativo) e voltar ao do mês anterior', async ({ page }) => {
		const { puts } = await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		await page.getByRole('button', { name: `Editar o saldo inicial de Dez/${ANO}` }).click();
		const campo = page.getByRole('textbox', { name: `Saldo inicial de Dez/${ANO}` });
		await campo.fill('-250,50');
		await page.getByRole('button', { name: 'Salvar' }).click();
		await expect.poll(() => puts.at(-1)).toEqual({ mes: `${ANO}-12`, valor: -250.5 });
		await expect(linhaMes(page, 'Dez').locator('td').nth(11)).toHaveText('50');
		await expect(linhaMes(page, 'Dez').locator('td').nth(11).locator('span[title]')).toHaveAttribute('title', /R\$\s49,50/);

		// back to the left edge of the table (the checks above scrolled it to the saldo final column)
		await page.getByTestId('fluxo-resumo').evaluate((el) => (el.scrollLeft = 0));
		// closing a modal gives the page back to screen readers (an unmounted open modal left #root aria-hidden)
		await expect(page.locator('#root')).not.toHaveAttribute('aria-hidden', 'true');
		await page.getByRole('button', { name: `Editar o saldo inicial de Dez/${ANO}` }).click();
		await page.getByRole('button', { name: 'Usar o saldo do mês anterior' }).click();
		await expect.poll(() => puts.at(-1)).toEqual({ mes: `${ANO}-12`, valor: null });
		await expect(linhaMes(page, 'Dez').locator('td').nth(11)).toHaveText('1.400');
	});

	test('com só algumas contas, o saldo (global) não aparece e o aviso explica', async ({ page }) => {
		await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		await page.getByRole('button', { name: /Pesquisar Fluxo de Caixa/ }).click();
		await page.getByText('SANTANDER RLF').click();
		await page.getByRole('button', { name: 'Gerar Fluxo de Caixa' }).click();
		await expect(page.getByText('O saldo inicial e o saldo final são globais')).toBeVisible();
		await expect(linhaMes(page, 'Nov').locator('td').nth(0)).toHaveText(/^—/);
		await expect(linhaMes(page, 'Nov').locator('td').nth(10)).toHaveText('600');
	});
});

test.describe('Fluxo de Caixa: troca rápida de ano (revisão 07/12/2026)', () => {
	test.skip(ANO !== 2026, 'example data is for Nov/Dec 2026');
	test('a resposta atrasada de outro ano não substitui o saldo do ano na tela', async ({ page }) => {
		await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		await expect(linhaMes(page, 'Nov').locator('td').nth(0)).toContainText('500');
		for (const ano of [String(ANO + 1), String(ANO)]) {
			await page.getByRole('button', { name: /Pesquisar Fluxo de Caixa/ }).click();
			await page.locator('#fluxo-filtro-ano').selectOption(ano);
			await page.getByRole('button', { name: 'Gerar Fluxo de Caixa' }).click();
		}
		await page.waitForTimeout(3500);
		await expect(linhaMes(page, 'Nov').locator('td').nth(0)).toContainText('500');
		await expect(page.getByTestId('fluxo-resumo')).not.toContainText('999.999');
	});
});

test.describe('Fluxo de Caixa: novo visual no celular', () => {
	test.skip(ANO !== 2026, 'example data is for Nov/Dec 2026');
	test('390px: sem rolagem lateral na página (a tabela rola dentro do quadro)', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await instalar(page);
		await page.goto('/relatorios/fluxo-de-caixa');
		await expect(page.getByTestId('evolucao')).toBeVisible();
		await expect(page.getByRole('region', { name: 'Gráfico do fluxo' }).locator('canvas')).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
	});
});
