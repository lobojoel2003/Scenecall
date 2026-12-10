import { error, fail } from '@sveltejs/kit';
import { callsByPerson } from '#lib/calls.ts';
import { db } from '#lib/server/db.ts';
import { baseUrl, str } from '#lib/server/http.ts';
import {
	getPersonByToken,
	personConflicts,
	replaceConflicts,
	type ConflictInput
} from '#lib/server/repo.ts';
import { checkPublishedAgainstConflicts, getSchedule } from '#lib/server/schedule.ts';
import { fromHHMM, todayIn } from '#lib/time.ts';
import type { RehearsalDay } from '#lib/types.ts';
import type { Actions, PageServerLoad } from './$types';

async function context(token: string) {
	const found = await getPersonByToken(token);
	if (!found) error(404, 'This link is not valid any more. Ask your stage manager for a new one.');
	const days = await db()<RehearsalDay[]>`select id, date, start_minute, end_minute, spaces, note
		from rehearsal_days where production_id = ${found.production.id} order by date`;
	return { ...found, days, today: todayIn(found.production.timezone) };
}

export const load: PageServerLoad = async (event) => {
	const { person, production, days, today } = await context(event.params.token);
	const conflicts = await personConflicts(person.id);
	const published = await getSchedule(production.id, 'published');
	const calls = published
		? (callsByPerson(published.placements, published.labels).get(person.id) ?? []).filter(
				(c) => c.date >= today
			)
		: [];
	const base = baseUrl(event);
	return {
		person: { name: person.name, submitted: person.conflictsSubmittedAt, role: person.role },
		production: { name: production.name, venue: production.venue },
		today,
		days: days.map((d) => {
			const mine = conflicts.filter((c) => c.date === d.date);
			const allDay = mine.some((c) => c.startMinute === null);
			const parts = mine.filter((c) => c.startMinute !== null);
			return {
				date: d.date,
				start: d.startMinute,
				end: d.endMinute,
				status: allDay ? 'out' : parts.length ? 'part' : 'free',
				from: parts.length ? Math.min(...parts.map((c) => c.startMinute!)) : d.startMinute,
				to: parts.length ? Math.max(...parts.map((c) => c.endMinute!)) : d.endMinute,
				note: mine
					.map((c) => c.note)
					.filter(Boolean)
					.join('; ')
			};
		}),
		calls,
		feed: `${base.replace(/^https?:/, 'webcal:')}/ical/${event.params.token}.ics`,
		download: `${base}/ical/${event.params.token}.ics`
	};
};

export const actions: Actions = {
	default: async ({ params, request }) => {
		const { person, production, days, today } = await context(params.token);
		const form = await request.formData();
		const editable = days.filter((d) => d.date >= today);
		const conflicts: ConflictInput[] = [];
		for (const d of editable) {
			const status = str(form, `status_${d.date}`);
			const note = str(form, `note_${d.date}`).slice(0, 200) || null;
			if (status === 'out')
				conflicts.push({ date: d.date, startMinute: null, endMinute: null, note });
			if (status === 'part') {
				const from = fromHHMM(str(form, `from_${d.date}`));
				const to = fromHHMM(str(form, `to_${d.date}`));
				if (from === null || to === null || to <= from)
					return fail(400, { error: `On ${d.date}, “can’t come from” must be before “until”.` });
				conflicts.push({ date: d.date, startMinute: from, endMinute: to, note });
			}
		}
		await replaceConflicts(
			person.id,
			editable.map((d) => d.date),
			conflicts
		);
		const broken = await checkPublishedAgainstConflicts(production, person);
		return {
			saved: true,
			count: conflicts.length,
			broken
		};
	}
};
