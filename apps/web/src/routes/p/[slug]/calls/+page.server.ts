import { fail } from '@sveltejs/kit';
import { baseUrl, str } from '#lib/server/http.ts';
import { callStatus, channels, recentNotifications, sendCalls } from '#lib/server/notify.ts';
import { loadProductionData, requireProduction } from '#lib/server/repo.ts';
import { addDays, todayIn } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const load: PageServerLoad = async ({ params, url }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const today = todayIn(production.timezone);
	const tomorrow = addDays(today, 1);
	const upcoming = data.days.map((d) => d.date).filter((d) => d >= today);
	const requested = url.searchParams.get('date');
	const date =
		requested && DATE.test(requested)
			? requested
			: (upcoming.find((d) => d >= tomorrow) ?? upcoming[0] ?? tomorrow);
	const statuses = await callStatus(production, date);
	const notifications = await recentNotifications(production.id, 25);
	return {
		date,
		today,
		tomorrow,
		upcoming: upcoming.slice(0, 12),
		channels: channels(),
		rows: statuses.map((s) => ({
			personId: s.person.id,
			name: s.person.name,
			role: s.person.role,
			email: s.person.email,
			phone: s.person.phone,
			call: s.call ?? null,
			sentAt: s.sentAt,
			lastSent: s.lastSent,
			changed: s.changed
		})),
		notifications
	};
};

export const actions: Actions = {
	send: async (event) => {
		const production = await requireProduction(event.params.slug);
		const form = await event.request.formData();
		const date = str(form, 'date');
		if (!DATE.test(date)) return fail(400, { error: 'Pick a date.' });
		const mode = form.get('mode') === 'all' ? 'all' : 'affected';
		const results = await sendCalls(production, date, mode, baseUrl(event));
		const failed = results.filter((r) => r.status === 'failed');
		return {
			sent: results.length,
			people: new Set(results.map((r) => r.personId)).size,
			outbox: results.filter((r) => r.channel === 'outbox').length,
			failed: failed.map((f) => `${f.name} (${f.channel}): ${f.error}`)
		};
	}
};
