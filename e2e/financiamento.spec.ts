import { test, expect } from '@playwright/test';
import { installAuthAndApiMocks } from './helpers/financiamentoApiMock';

/**
 * Verification (D1 + Worker logs) — run manually or in CI with a real Worker:
 *   wrangler d1 execute financeiro_db --remote --command "SELECT COUNT(*) FROM parcelaFinanciamento WHERE idFinanciamento = <id>;"
 *   wrangler tail
 * See also: verificar_financiamentos_fluxo.sql and migration_financiamentos_legacy_juros.sql at repo root.
 */

test.describe('Financiamentos page', () => {
	test('loads list and shows Novo Financiamento', async ({ page }) => {
		await installAuthAndApiMocks(page, { financiamentos: [] });
		await page.goto('/financeiro/financiamento');
		await expect(page.getByRole('button', { name: /Novo Financiamento/i })).toBeVisible();
		await expect(page.getByText(/Nenhum financiamento encontrado/i)).toBeVisible();
	});

	test('card view shows overdue warning for past-due open parcel', async ({ page }) => {
		const past = '2020-06-15';
		await installAuthAndApiMocks(page, {
			financiamentos: [
				{
					id: 42,
					idBanco: 1,
					idPessoa: null,
					responsavel: 'Resp E2E',
					dataContrato: '2020-01-01',
					valor: 10000,
					taxaJurosAnual: 10,
					totalJuros: null,
					numeroContrato: 'C51221539-8',
					numeroGarantia: null,
					observacao: null,
					dataVencimentoPrimeiraParcela: past,
					dataVencimentoUltimaParcela: past,
					modalidade: 'CUSTEIO',
					nomeModalidadeParticular: null,
					parcelasList: [
						{
							id: 501,
							idFinanciamento: 42,
							idMovimentoBancario: null,
							valor: 10000,
							status: 'Aberto',
							numParcela: 1,
							dt_lancamento: '2020-01-01',
							dt_vencimento: past,
							dt_liquidacao: null,
						},
					],
				},
			],
		});
		await page.goto('/financeiro/financiamento');
		await expect(page.getByText('C51221539-8')).toBeVisible();
		await expect(page.getByTestId('financiamento-overdue-icon')).toBeVisible();
	});

	test('new financing modal opens', async ({ page }) => {
		await installAuthAndApiMocks(page, { financiamentos: [] });
		await page.goto('/financeiro/financiamento');
		await page.getByRole('button', { name: /Novo Financiamento/i }).click();
		await expect(page.getByRole('heading', { name: /Novo Financiamento/i })).toBeVisible();
		await expect(page.getByText('Taxa de juros (% a.a.)')).toBeVisible();
	});

	test('novo credor é cadastrado dentro do formulário do contrato e já fica selecionado', async ({ page }) => {
		const criadas: Array<Record<string, unknown>> = [];
		await installAuthAndApiMocks(page, { financiamentos: [], pessoas: [{ id: 7, nome: 'Tair' }], onPessoaCriada: (b) => criadas.push(b) });
		await page.goto('/financeiro/financiamento');
		await page.getByRole('button', { name: /Novo Financiamento/i }).click();
		const credor = page.locator('#fin-credor');
		await expect(credor.locator('option', { hasText: 'Tair' })).toHaveCount(1);

		// a name already registered is reused, not duplicated
		await page.getByRole('button', { name: '+ Novo credor' }).click();
		await page.getByLabel('Nome do novo credor').fill('  tair ');
		await page.getByRole('button', { name: 'Cadastrar credor' }).click();
		await expect(credor).toHaveValue('p:7');
		expect(criadas).toHaveLength(0);

		// a new one is created as a pessoa and selected
		await page.getByRole('button', { name: '+ Novo credor' }).click();
		await page.getByRole('button', { name: 'Cadastrar credor' }).click();
		await expect(page.getByRole('alert').filter({ hasText: 'Informe o nome do credor' })).toBeVisible();
		await page.getByLabel('Nome do novo credor').fill('Nadir Fernandes');
		await page.getByLabel('Tipo do novo credor').selectOption('juridica');
		await page.getByRole('button', { name: 'Cadastrar credor' }).click();
		await expect(credor).toHaveValue('p:501');
		await expect(credor.locator('option:checked')).toHaveText('Nadir Fernandes');
		expect(criadas).toHaveLength(1);
		expect(criadas[0]).toMatchObject({ nome: 'Nadir Fernandes', tipo: 'juridica', ativo: true });
		await expect(page.getByLabel('Nome do novo credor')).toHaveCount(0);
	});
});
