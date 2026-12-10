import { callsByPerson } from '#lib/calls.ts';
import { baseUrl } from '#lib/server/http.ts';
import { loadProductionData, requireProduction } from '#lib/server/repo.ts';
import { getSchedule } from '#lib/server/schedule.ts';
import { todayIn } from '#lib/time.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const production = await requireProduction(event.params.slug);
	const data = await loadProductionData(production);
	const [published, draft] = await Promise.all([
		getSchedule(production.id, 'published'),
		getSchedule(production.id, 'draft')
	]);
	const today = todayIn(production.timezone);
	const actors = data.people.filter((p) => p.role === 'actor');
	const upcoming = published
		? [...new Set(published.placements.filter((p) => p.date >= today).map((p) => p.date))]
				.sort()
				.slice(0, 4)
				.map((date) => ({
					date,
					items: published.placements
						.filter((p) => p.date === date)
						.map((p) => ({
							...p,
							label: published.labels[p.taskId]?.label ?? p.taskId,
							kind: published.labels[p.taskId]?.kind ?? 'work'
						}))
				}))
		: [];
	const calls = published ? callsByPerson(published.placements, published.labels) : new Map();
	const sceneChars = new Set(data.sceneCharacters.map((s) => s.characterId));
	const checklist = [
		{ done: data.scenes.length > 0, label: 'Scene breakdown entered', href: 'scenes' },
		{
			done:
				data.characters.length > 0 &&
				data.characters.every((c) => c.personId || !sceneChars.has(c.id)),
			label: 'Every character has an actor',
			href: 'cast'
		},
		{ done: data.days.length > 0, label: 'Rehearsal calendar set', href: 'calendar' },
		{
			done: actors.length > 0 && actors.every((a) => a.conflictsSubmittedAt),
			label: 'Everyone has sent their conflicts',
			href: 'cast'
		},
		{ done: data.rules.some((r) => r.enabled), label: "Director's rules set", href: 'rules' },
		{ done: Boolean(published), label: 'Schedule published', href: 'schedule' }
	];
	return {
		today,
		published: published && {
			version: published.version,
			stats: published.stats,
			explanations: published.explanations,
			publishedAt: published.publishedAt
		},
		draft: draft && { version: draft.version, stats: draft.stats },
		upcoming,
		actorsCalled: calls.size,
		actors: actors.length,
		submitted: actors.filter((a) => a.conflictsSubmittedAt).length,
		conflicts: data.conflicts.length,
		checklist,
		feedUrl: `${baseUrl(event)}/ical/p-${production.feedToken}.ics`
	};
};
