import { error } from '@sveltejs/kit';
import { callsByPerson } from '#lib/calls.ts';
import { db } from '#lib/server/db.ts';
import { personEvents, productionEvents, renderCalendar } from '#lib/server/ical.ts';
import { getPersonByToken, getProductionByFeed } from '#lib/server/repo.ts';
import { getSchedule } from '#lib/server/schedule.ts';
import type { RequestHandler } from './$types';

const headers = (name: string) => ({
	'content-type': 'text/calendar; charset=utf-8',
	'content-disposition': `inline; filename="${name}.ics"`,
	'cache-control': 'private, max-age=300'
});

/** `/ical/<person-token>.ics` for one person's calls; `/ical/p-<feed-token>.ics` for everything. */
export const GET: RequestHandler = async ({ params }) => {
	const m = /^(p-)?([A-Za-z0-9_-]{8,64})\.ics$/.exec(params.file);
	if (!m) error(404, 'Not a calendar feed.');
	if (m[1]) {
		const production = await getProductionByFeed(m[2]);
		if (!production) error(404, 'Not a calendar feed.');
		const published = await getSchedule(production.id, 'published');
		const people = await db()<
			{ id: string; name: string }[]
		>`select id, name from people where production_id = ${production.id}`;
		const events = published
			? productionEvents(
					production,
					published.placements,
					published.labels,
					new Map(people.map((p) => [p.id, p.name]))
				)
			: [];
		return new Response(renderCalendar(`${production.name} rehearsals`, events), {
			headers: headers(production.slug)
		});
	}
	const found = await getPersonByToken(m[2]);
	if (!found) error(404, 'Not a calendar feed.');
	const published = await getSchedule(found.production.id, 'published');
	const calls = published
		? (callsByPerson(published.placements, published.labels).get(found.person.id) ?? [])
		: [];
	return new Response(
		renderCalendar(
			`${found.production.name}: ${found.person.name}`,
			personEvents(found.production, calls)
		),
		{ headers: headers('my-calls') }
	);
};
