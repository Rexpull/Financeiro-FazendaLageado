// Relatórios › Movimentações sem efeito (asked by the client on 02/12/2026): the month's lines in three groups with
// totals, reclassification from the report and Excel export.
import { test, expect, type Page } from '@playwright/test';
import { installConciliacaoMocks } from './helpers/conciliacaoApiMock';

const MOCK_ORIGIN = process.env.PLAYWRIGHT_API_MOCK_ORIGIN ?? 'http://127.0.0.1:19999';

const linha = (id: number, historico: string, valor: number, idPlanoContas: number | null, grupo: string, dia = '2026-11-03') => ({
	id,
	dtMovimento: `${dia}T00:00:00.000Z`,
	historico,
	valor,
	tipoMovimento: valor < 0 ? 'D' : 'C',
	idContaCorrente: 24,
	conta: 'BB GFS',
	bancoCodigo: '001',
	idPlanoContas,
	grupo,
});

const LINHAS = [
	linha(1, 'Pix enviado Ronaldo', -145000, 171, 'internas'),
	linha(2, 'TED recebida BB RLF', 100000, 171, 'internas', '2026-11-04'),
	linha(3, 'APLICACAO FUNDO', -2865301.44, 233, 'aplicacoes', '2026-11-10'),
	linha(4, 'RESGATE FUNDO', 2777590.77, 233, 'aplicacoes', '2026-11-20'),
	linha(5, 'Premio de Opcao', -6496.7, 309, 'estornos', '2026-11-18'),
];

async function abrir(page: Page) {
	const consultas: string[] = [];
	const api = await installConciliacaoMocks(page, {
		movimentos: LINHAS.map((l) => ({ id: l.id, historico: l.historico, valor: l.valor, idPlanoContas: l.idPlanoContas, modalidadeMovimento: 'transferencia' })),
	});
	await page.route(`${MOCK_ORIGIN}/api/relatorio/sem-efeito**`, (route) => {
		consultas.push(new URL(route.request().url()).search);
		return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LINHAS) });
	});
	await page.goto('/relatorios/sem-efeito', { waitUntil: 'networkidle' });
	return { api, consultas };
}

test('mostra os três grupos com entradas, saídas e líquido', async ({ page }) => {
	const { consultas } = await abrir(page);
	await page.getByLabel('Mês').fill('2026-11');
	await page.getByRole('button', { name: 'Buscar' }).click();
	await expect.poll(() => consultas.at(-1)).toBe('?dataInicio=2026-11-01&dataFim=2026-11-30');

	const internas = page.getByRole('region', { name: 'Movimentações internas' });
	await expect(internas).toContainText(/Líquido\s*-R\$\s45\.000,00/);
	await expect(internas.locator('tbody tr')).toHaveCount(2);
	const aplicacoes = page.getByRole('region', { name: 'Aplicações e resgates' });
	await expect(aplicacoes).toContainText(/Líquido\s*-R\$\s87\.710,67/);
	const estornos = page.getByRole('region', { name: 'Estornos e duplicidades' });
	await expect(estornos).toContainText('Premio de Opcao');
	await expect(page.getByRole('region', { name: 'Sem tipo definido' })).toHaveCount(0);
	await expect(page.getByText(/Total do mês:.*líquido\s*-R\$\s139\.207,37/)).toBeVisible();
});

test('reclassifica uma linha pelo mesmo modal da conciliação e recarrega o relatório', async ({ page }) => {
	const { api, consultas } = await abrir(page);
	const antes = consultas.length;
	await page.getByRole('button', { name: /Reclassificar Premio de Opcao/ }).click();
	await expect(page.getByRole('heading', { name: 'Classificar lançamento' })).toBeVisible();
	// the modal opens on the line's current kind (estorno) once Parâmetros load
	await expect(page.locator('input[name="filterMode"][value="estorno"]')).toBeChecked();
	await page.getByText('Aplicação/resgate de investimentos').click();
	await expect(page.locator('input[name="filterMode"][value="aplicacao"]')).toBeChecked();
	await page.getByRole('button', { name: 'Salvar classificação' }).click();

	await expect.poll(() => api.puts.length).toBe(1);
	expect(api.puts[0]).toMatchObject({ id: 5, body: { modalidadeMovimento: 'transferencia', idPlanoContas: 233 } });
	await expect.poll(() => consultas.length).toBeGreaterThan(antes);
	// the modal closed and gave the page back to screen readers
	await expect(page.getByRole('heading', { name: 'Classificar lançamento' })).toHaveCount(0);
	await expect(page.locator('#root')).not.toHaveAttribute('aria-hidden', 'true');
});

test('exporta o Excel com o resumo e uma aba por grupo', async ({ page }) => {
	await abrir(page);
	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar Excel' }).click()]);
	expect(download.suggestedFilename()).toMatch(/^movimentacoes_sem_efeito_\d{4}-\d{2}\.xlsx$/);
	const XLSX = await import('xlsx');
	const { readFileSync } = await import('node:fs');
	const wb = XLSX.read(readFileSync(await download.path()));
	expect(wb.SheetNames).toEqual(['Resumo', 'Movimentações internas', 'Aplicações e resgates', 'Estornos e duplicidades']);
	const resumo = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Resumo']);
	expect(resumo.find((r) => r.Grupo === 'Aplicações e resgates')).toMatchObject({ Entradas: 2777590.77, Saídas: 2865301.44, Líquido: -87710.67 });
});
