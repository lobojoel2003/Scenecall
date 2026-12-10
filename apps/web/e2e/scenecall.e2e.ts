import { devices, expect, test, type Page } from '@playwright/test';

async function createDemo(page: Page): Promise<string> {
	await page.goto('/');
	await page.getByRole('button', { name: 'Try the demo production' }).click();
	await page.waitForURL(/\/p\/a-midsummer-nights-dream/);
	return new URL(page.url()).pathname;
}

test('health and version endpoints report build metadata', async ({ request }) => {
	const health = await request.get('/api/health');
	expect(health.ok()).toBe(true);
	expect(await health.json()).toEqual({ status: 'ok', database: 'ok' });
	const version = (await (await request.get('/api/version')).json()) as {
		name: string;
		full_version: string;
		solver: { name: string };
	};
	expect(version.name).toBe('scenecall-web');
	expect(version.full_version).toMatch(/^\d+\.\d+\.\d+\+build\./);
	expect(version.solver.name).toBe('scenecall-solver');
});

test('the whole loop: solve, publish, an actor adds a conflict, repair, call only the affected', async ({
	page,
	browser,
	request
}) => {
	const base = await createDemo(page);
	await expect(page.getByRole('heading', { name: "A Midsummer Night's Dream" })).toBeVisible();
	await expect(page.getByText('Every character has an actor')).toBeVisible();

	// Breakdown grid is filled in from the demo.
	await page.goto(`${base}/scenes`);
	await expect(page.getByRole('checkbox', { name: 'Bottom in Act 1, Scene 2' })).toBeChecked();
	await expect(page.getByRole('checkbox', { name: 'Theseus in Act 1, Scene 2' })).not.toBeChecked();

	// Solve and review the trade-offs.
	await page.goto(`${base}/schedule`);
	await page.getByRole('button', { name: 'Solve schedule' }).click();
	await expect(page.getByText(/Version 1: \d+ of \d+ items with full cast/)).toBeVisible({
		timeout: 90_000
	});
	await expect(
		page.getByText(/cannot have their full cast until .*Marcus Bell is unavailable before then/)
	).toBeVisible();
	await expect(
		page.getByText(/Full run-through 3 of 3 did not fit|Full run-through · 3 of 3 did not fit/)
	).toBeVisible();
	await page.getByRole('button', { name: 'Publish v1' }).click();
	await expect(page.getByText('Published.')).toBeVisible();

	// Everyone called on the first rehearsal day gets their call.
	await page.goto(`${base}/calls`);
	const heading = (await page.getByRole('heading', { level: 2 }).first().textContent()) ?? '';
	const firstName = (await page
		.locator('tbody tr')
		.first()
		.locator('b')
		.first()
		.textContent())!.trim();
	await page.getByRole('button', { name: 'Send to everyone called' }).click();
	await expect(page.getByText(/Sent calls? to \d+/)).toBeVisible();
	await expect(page.getByText('Up to date').first()).toBeVisible();

	// That actor opens their personal link on a phone and can't make that day after all.
	await page.goto(`${base}/cast`);
	const link = await page
		.locator('tr', { hasText: firstName })
		.getByRole('link', { name: 'Open' })
		.getAttribute('href');
	const phone = await browser.newPage({ ...devices['iPhone 13'] });
	await phone.goto(link!);
	await expect(phone.getByRole('heading', { name: `Hi ${firstName.split(' ')[0]}` })).toBeVisible();
	const shortDate = heading
		.replace('Calls for ', '')
		.replace(/^(\w{3})\w*/, '$1')
		.split(' ')
		.slice(0, 3)
		.join(' ');
	const day = phone.locator('.day', { hasText: shortDate }).first();
	await day.getByRole('radio', { name: 'Can’t' }).click();
	await day.getByPlaceholder(/Reason/).fill('Dentist');
	await phone.getByRole('button', { name: /Save changes|Send my conflicts/ }).click();
	await expect(phone.getByText(/Your stage manager has been told/)).toBeVisible();
	await phone.close();

	// The stage manager sees the schedule needs repair and repairs it with few moves.
	await page.goto(base);
	await expect(page.getByText('The published schedule is out of date.')).toBeVisible();
	await page.goto(`${base}/schedule`);
	await page.getByRole('button', { name: 'Repair schedule' }).click();
	await expect(page.getByText(/Version 2:/)).toBeVisible({ timeout: 90_000 });
	await expect(
		page.getByText(/Compared with the published schedule: \d+ items change/)
	).toBeVisible();
	await expect(page.getByText(/can no longer make the old slot/).first()).toBeVisible();
	await page.getByRole('button', { name: 'Publish v2' }).click();
	await expect(page.getByText('Published.')).toBeVisible();

	// Only the people whose call changed get a new message.
	await page.goto(`${base}/calls`);
	const affected = page.getByRole('button', { name: /Send to \d+ affected/ });
	const label = (await affected.textContent()) ?? '';
	const count = Number(/Send to (\d+)/.exec(label)?.[1]);
	expect(count).toBeGreaterThan(0);
	await affected.click();
	await expect(page.getByText(new RegExp(`Sent calls? to ${count}`))).toBeVisible();
	await expect(page.getByRole('button', { name: 'Send to 0 affected' })).toBeDisabled();

	// The outbox holds the messages because no email/SMS provider is configured in tests.
	await expect(page.getByText('Email and SMS are not configured')).toBeVisible();

	// Calendar feeds work for the production and for one actor.
	await page.goto(base);
	const feed = await page.getByRole('button', { name: 'Copy calendar feed' }).getAttribute('title');
	const ics = await (await request.get(new URL(feed!).pathname)).text();
	expect(ics).toContain('BEGIN:VCALENDAR');
	expect(ics).toContain('BEGIN:VEVENT');
	const mine = await request.get(link!.replace('/c/', '/ical/') + '.ics');
	expect(mine.headers()['content-type']).toContain('text/calendar');
});

test('rules can be added, softened and switched off', async ({ page }) => {
	const base = await createDemo(page);
	await page.goto(`${base}/rules`);
	await page.getByLabel('Type').selectOption('daily_cap');
	await page.getByLabel('Hours per person per day').fill('2.5');
	await page.getByRole('button', { name: 'Add rule' }).click();
	await expect(
		page.getByText('Added “Nobody called for more than 150 minutes a day”.')
	).toBeVisible();
	const rule = page.locator('article', {
		hasText: 'Nobody called for more than 150 minutes a day'
	});
	await rule.getByRole('button', { name: 'Hard' }).click();
	await expect(rule.getByRole('button', { name: 'Soft' })).toBeVisible();
	await rule.getByRole('switch').click();
	await expect(rule.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
});

test('a new production from a pasted breakdown', async ({ page }) => {
	await page.goto('/');
	await page.getByLabel('Name').fill(`Test show ${Date.now()}`);
	await page.getByRole('button', { name: 'Create production' }).click();
	await page.waitForURL(/\/scenes$/);
	await page
		.getByLabel(/One scene per line/)
		.fill('1.1 Opening: Ana, Ben\n1.2: Ben, Cy\n2.1 Finale: Ana, Ben, Cy');
	await expect(page.getByText('3 scenes')).toBeVisible();
	await page.getByRole('button', { name: 'Import scenes' }).click();
	await expect(page.getByText('Imported 3 scenes and 3 new characters.')).toBeVisible();
	await expect(page.getByRole('checkbox', { name: 'Cy in Act 1, Scene 2' })).toBeChecked();
});

test('cron endpoint needs its secret and unknown pages 404', async ({ request, page }) => {
	expect((await request.post('/api/cron/calls', { data: {} })).status()).toBe(401);
	const ok = await request.post('/api/cron/calls', {
		data: {},
		headers: { authorization: 'Bearer e2e-cron-secret' }
	});
	expect(ok.ok()).toBe(true);
	expect(((await ok.json()) as { ok: boolean }).ok).toBe(true);
	const res = await page.goto('/p/does-not-exist');
	expect(res?.status()).toBe(404);
	await expect(page.getByText('Nothing on this stage')).toBeVisible();
	expect((await request.get('/c/not-a-real-token')).status()).toBe(404);
});

test('a leaked personal link can be replaced without losing conflicts', async ({
	page,
	request
}) => {
	const base = await createDemo(page);
	await page.goto(`${base}/cast`);
	const row = page.locator('tr', { hasText: 'Marcus Bell' });
	const oldLink = await row.getByRole('link', { name: 'Open' }).getAttribute('href');
	expect((await request.get(oldLink!)).status()).toBe(200);
	await row.getByRole('button', { name: 'Edit' }).click();
	page.once('dialog', (d) => void d.accept());
	await page.getByRole('button', { name: 'New private link' }).click();
	await expect(page.getByText('New private link made.')).toBeVisible();
	expect((await request.get(oldLink!)).status()).toBe(404);
	const newLink = await page
		.locator('tr', { hasText: 'Marcus Bell' })
		.getByRole('link', { name: 'Open' })
		.getAttribute('href');
	expect(newLink).not.toBe(oldLink);
	await page.goto(newLink!);
	await expect(page.locator('.day.status-out').first()).toBeVisible();
});
