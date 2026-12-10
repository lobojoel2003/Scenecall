import { fail } from '@sveltejs/kit';
import { int, optStr, str } from '#lib/server/http.ts';
import {
	deleteDay,
	loadProductionData,
	requireProduction,
	updateDay,
	upsertDays
} from '#lib/server/repo.ts';
import { addDays, daysBetween, fromHHMM, todayIn, weekday } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const perDay = new Map<string, number>();
	for (const c of data.conflicts) perDay.set(c.date, (perDay.get(c.date) ?? 0) + 1);
	return {
		days: data.days.map((d) => ({ ...d, conflicts: perDay.get(d.date) ?? 0 })),
		today: todayIn(production.timezone)
	};
};

export const actions: Actions = {
	generate: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const from = str(form, 'from');
		const to = str(form, 'to');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from)
			return fail(400, { error: 'Choose a start and end date, in order.' });
		if (daysBetween(from, to) > 366)
			return fail(400, { error: 'That is more than a year of rehearsals.' });
		const pattern = new Map<number, { start: number; end: number; spaces: number }>();
		for (let wd = 0; wd < 7; wd++) {
			if (form.get(`on${wd}`) !== 'on') continue;
			const start = fromHHMM(str(form, `start${wd}`));
			const end = fromHHMM(str(form, `end${wd}`));
			if (start === null || end === null || end <= start)
				return fail(400, { error: 'Each chosen weekday needs a start time before its end time.' });
			pattern.set(wd, {
				start,
				end,
				spaces: Math.max(1, Math.min(20, int(form, `spaces${wd}`, 1)))
			});
		}
		if (!pattern.size) return fail(400, { error: 'Tick at least one weekday.' });
		const days = [];
		for (let d = from; d <= to; d = addDays(d, 1)) {
			const p = pattern.get(weekday(d));
			if (p) days.push({ date: d, startMinute: p.start, endMinute: p.end, spaces: p.spaces });
		}
		const n = await upsertDays(production.id, days);
		return {
			saved: `Added ${n} rehearsal days${n < days.length ? ` (${days.length - n} already existed)` : ''}.`
		};
	},
	add: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const date = str(form, 'date');
		const start = fromHHMM(str(form, 'start'));
		const end = fromHHMM(str(form, 'end'));
		if (!date || start === null || end === null || end <= start)
			return fail(400, { error: 'A day needs a date and a start time before its end time.' });
		await upsertDays(production.id, [
			{ date, startMinute: start, endMinute: end, spaces: 1, note: optStr(form, 'note') }
		]);
		return { saved: 'Day added.' };
	},
	update: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const start = fromHHMM(str(form, 'start'));
		const end = fromHHMM(str(form, 'end'));
		if (start === null || end === null || end <= start)
			return fail(400, { error: 'Start must be before end.' });
		await updateDay(production.id, str(form, 'id'), {
			startMinute: start,
			endMinute: end,
			spaces: Math.max(1, Math.min(20, int(form, 'spaces', 1))),
			note: optStr(form, 'note')
		});
		return { saved: 'Day saved.' };
	},
	delete: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deleteDay(production.id, str(await request.formData(), 'id'));
		return { saved: 'Day removed.' };
	}
};
