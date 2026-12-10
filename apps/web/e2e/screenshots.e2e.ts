/**
 * Regenerates the README screenshots in docs/images. Run with:
 *   SCREENSHOTS=1 npx playwright test screenshots
 */
import { devices, expect, test } from '@playwright/test';
import path from 'node:path';

const out = (name: string) => path.resolve(import.meta.dirname, '../../../docs/images', name);

test.skip(!process.env.SCREENSHOTS, 'set SCREENSHOTS=1 to regenerate README images');
test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 960 } });

test('README screenshots', async ({ page, browser }) => {
	test.setTimeout(300_000);
	await page.goto('/');
	await page.getByRole('button', { name: 'Try the demo production' }).click();
	await page.waitForURL(/\/p\/a-midsummer-nights-dream/);
	const base = new URL(page.url()).pathname;

	await page.goto(`${base}/scenes`);
	await page.locator('form.card').first().scrollIntoViewIfNeeded();
	await page.screenshot({
		path: out('scene-grid.png'),
		clip: { x: 0, y: 400, width: 1440, height: 620 }
	});

	await page.goto(`${base}/conflicts`);
	await page.screenshot({
		path: out('availability.png'),
		clip: { x: 0, y: 150, width: 1440, height: 640 }
	});

	await page.goto(`${base}/schedule`);
	await page.getByRole('button', { name: 'Solve schedule' }).click();
	await expect(page.getByText(/Version 1:/)).toBeVisible({ timeout: 90_000 });
	await page.mouse.move(0, 0);
	await page.waitForTimeout(400);
	await page.screenshot({ path: out('schedule.png') });
	await page.getByRole('button', { name: 'Publish v1' }).click();
	await expect(page.getByText('Published.')).toBeVisible();

	await page.goto(`${base}/calls`);
	const heading = (await page.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
	await page.getByRole('button', { name: 'Send to everyone called' }).click();
	await expect(page.getByText(/Sent calls? to/)).toBeVisible();

	// An actor's phone: mark the first rehearsal day as a conflict.
	await page.goto(`${base}/cast`);
	const link = await page
		.locator('tr', { hasText: 'Clara Whitfield' })
		.getByRole('link', { name: 'Open' })
		.getAttribute('href');
	const phone = await browser.newPage({ ...devices['iPhone 13'] });
	await phone.goto(link!);
	const shortDate = heading.replace('Calls for ', '').replace(/^(\w{3})\w*/, '$1');
	const day = phone.locator('.day', { hasText: shortDate }).first();
	await day.getByRole('radio', { name: 'Part' }).click();
	await day
		.locator('input[type=time]')
		.first()
		.fill(heading.includes('Sat') ? '10:00' : '19:00');
	await day
		.locator('input[type=time]')
		.nth(1)
		.fill(heading.includes('Sat') ? '13:00' : '21:00');
	await day.getByPlaceholder(/Reason/).fill('Dentist');
	await phone.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
	await phone.getByRole('heading', { name: 'When can’t you make it?' }).scrollIntoViewIfNeeded();
	await phone.evaluate(() => window.scrollBy(0, -16));
	await phone.screenshot({ path: out('actor-phone.png') });
	await phone.getByRole('button', { name: /Save changes|Send my conflicts/ }).click();
	await expect(phone.getByText(/Saved/)).toBeVisible();
	await phone.close();

	await page.goto(`${base}/schedule`);
	await page.getByRole('button', { name: 'Repair schedule' }).click();
	await expect(page.getByText(/Version 2:/)).toBeVisible({ timeout: 90_000 });
	await page.locator('.item.changed').first().scrollIntoViewIfNeeded();
	await page.evaluate(() => window.scrollBy(0, -260));
	await page.mouse.move(0, 0);
	await page.waitForTimeout(400);
	await page.screenshot({ path: out('repair.png') });
	await page.getByRole('button', { name: 'Publish v2' }).click();
	await expect(page.getByText('Published.')).toBeVisible();

	await page.goto(`${base}/calls`);
	await page.screenshot({ path: out('calls.png') });

	await page.goto(base);
	await page.screenshot({ path: out('overview.png') });

	await page.goto(`${base}/rules`);
	await page.screenshot({
		path: out('rules.png'),
		clip: { x: 0, y: 150, width: 1440, height: 640 }
	});
});
