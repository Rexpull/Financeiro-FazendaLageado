import { expect, test, type Page } from '@playwright/test';

/**
 * Login artwork: the farm's NEW logo sits above the dairy cow, in place of the old one.
 * The artwork is a single picture (1536x1024, shown whole at 3:2), so the checks read its pixels:
 * - the old logo had a red "FAZENDA" line; the new logo has no red at all;
 * - the new logo (brown letters, green swoosh, yellow sun) is there above "FINANCEIRO".
 */

type Amostra = {
	larguraNatural: number;
	alturaNatural: number;
	razaoNaTela: number;
	vermelhos: number;
	marrons: number;
	verdes: number;
	amarelos: number;
};

async function amostrarArte(page: Page): Promise<Amostra> {
	const arte = page.getByRole('img', { name: /Fazenda Lageado/ });
	await expect(arte).toBeVisible();
	await expect.poll(() => arte.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
	return arte.evaluate((img: HTMLImageElement) => {
		const c = document.createElement('canvas');
		c.width = img.naturalWidth;
		c.height = img.naturalHeight;
		const ctx = c.getContext('2d')!;
		ctx.drawImage(img, 0, 0);
		// the logo area: centre panel, above the FINANCEIRO line (y < 250 in the 1536x1024 art)
		const { data } = ctx.getImageData(430, 10, 680, 236);
		let vermelhos = 0, marrons = 0, verdes = 0, amarelos = 0;
		for (let i = 0; i < data.length; i += 4) {
			const r = data[i], g = data[i + 1], b = data[i + 2];
			if (r > 150 && g < 80 && b < 80) vermelhos++;
			if (r < 90 && g < 60 && b < 50 && r > b) marrons++;
			if (g > 90 && g > r + 30 && g > b + 40) verdes++;
			if (r > 220 && g > 160 && b < 90) amarelos++;
		}
		const box = img.getBoundingClientRect();
		return {
			larguraNatural: img.naturalWidth,
			alturaNatural: img.naturalHeight,
			razaoNaTela: box.width / box.height,
			vermelhos,
			marrons,
			verdes,
			amarelos,
		};
	});
}

test.describe('Login: arte com o logo novo', () => {
	test('a arte mostra o logo novo inteiro e não tem mais o logo antigo', async ({ page }) => {
		await page.goto('/login');
		await expect(page.getByRole('heading', { name: 'Bem-vindo!' })).toBeVisible();

		const a = await amostrarArte(page);
		expect(a.larguraNatural).toBe(1536);
		expect(a.alturaNatural).toBe(1024);
		expect(a.razaoNaTela).toBeCloseTo(1.5, 1); // whole picture, no crop

		expect(a.vermelhos).toBeLessThan(20); // old logo's red "FAZENDA" is gone
		expect(a.marrons).toBeGreaterThan(5000); // new logo's brown lettering
		expect(a.verdes).toBeGreaterThan(5000); // new logo's green swoosh
		expect(a.amarelos).toBeGreaterThan(2000); // new logo's sun
	});

	test('no celular a arte fica inteira acima do formulário, sem rolagem lateral', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/login');
		const a = await amostrarArte(page);
		expect(a.razaoNaTela).toBeCloseTo(1.5, 1);
		const rolagemLateral = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
		expect(rolagemLateral).toBe(false);
		await expect(page.getByLabel('Usuário')).toBeVisible();
		await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
	});
});
