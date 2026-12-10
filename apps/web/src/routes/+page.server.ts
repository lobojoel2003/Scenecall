import { fail, redirect } from '@sveltejs/kit';
import { createDemo } from '#lib/server/demo.ts';
import { optStr, str } from '#lib/server/http.ts';
import { createProduction, listProductions } from '#lib/server/repo.ts';
import { isValidTimeZone } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ productions: await listProductions() });

export const actions: Actions = {
	create: async ({ request }) => {
		const form = await request.formData();
		const name = str(form, 'name');
		const timezone = str(form, 'timezone') || 'America/New_York';
		if (!name) return fail(400, { error: 'Give the production a name.', name });
		if (!isValidTimeZone(timezone))
			return fail(400, { error: `Unknown time zone “${timezone}”.`, name });
		const p = await createProduction({
			name,
			venue: optStr(form, 'venue'),
			timezone,
			opening: optStr(form, 'opening')
		});
		redirect(303, `/p/${p.slug}/scenes`);
	},
	demo: async () => {
		const slug = await createDemo();
		redirect(303, `/p/${slug}`);
	}
};
