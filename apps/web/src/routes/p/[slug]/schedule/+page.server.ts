import { fail } from '@sveltejs/kit';
import { diffCalls } from '#lib/calls.ts';
import { baseUrl, int, str } from '#lib/server/http.ts';
import { sendCalls } from '#lib/server/notify.ts';
import { loadProductionData, requireProduction, setLock } from '#lib/server/repo.ts';
import {
	discardDraft,
	getSchedule,
	listSchedules,
	publishDraft,
	solveProduction
} from '#lib/server/schedule.ts';
import { SolverError } from '#lib/server/solver.ts';
import { addDays, todayIn } from '#lib/time.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const [draft, published, versions] = await Promise.all([
		getSchedule(production.id, 'draft'),
		getSchedule(production.id, 'published'),
		listSchedules(production.id)
	]);
	const showPublished = url.searchParams.get('view') === 'published';
	const current = showPublished ? published : (draft ?? published);
	const today = todayIn(production.timezone);
	const tomorrow = addDays(today, 1);
	const names = Object.fromEntries(data.people.map((p) => [p.id, p.name]));
	const diffs = draft && published && current === draft ? diffCalls(published, draft, today) : [];
	return {
		today,
		tomorrow,
		names,
		days: data.days,
		locks: data.locks.map((l) => l.taskId),
		versions,
		hasDraft: Boolean(draft),
		hasPublished: Boolean(published),
		current,
		isDraft: current !== null && current === draft,
		affected: {
			people: [...new Set(diffs.map((d) => d.personId))].map((id) => names[id] ?? id),
			tomorrow: diffs.filter((d) => d.date === tomorrow).length
		}
	};
};

export const actions: Actions = {
	solve: async ({ params }) => {
		const production = await requireProduction(params.slug);
		try {
			const { schedule, warnings } = await solveProduction(production);
			return {
				solved: `Version ${schedule.version}: ${schedule.stats.tasks_scheduled} of ${schedule.stats.tasks_total} items with full cast in ${schedule.stats.wall_time.toFixed(1)} s.`,
				warnings
			};
		} catch (e) {
			if (e instanceof SolverError) return fail(502, { error: e.message });
			throw e;
		}
	},
	publish: async ({ params }) => {
		const production = await requireProduction(params.slug);
		const { diffs, tomorrow } = await publishDraft(production);
		const people = new Set(diffs.map((d) => d.personId));
		return {
			published: true,
			changedPeople: people.size,
			tomorrowChanged: diffs.filter((d) => d.date === tomorrow).length
		};
	},
	discard: async ({ params }) => {
		const production = await requireProduction(params.slug);
		await discardDraft(production.id);
		return { discarded: true };
	},
	lock: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const taskId = str(form, 'task');
		if (form.get('unlock') === '1') await setLock(production.id, { taskId, remove: true });
		else
			await setLock(production.id, {
				taskId,
				date: str(form, 'date'),
				startMinute: int(form, 'start', 0)
			});
	},
	sendTomorrow: async (event) => {
		const production = await requireProduction(event.params.slug);
		const tomorrow = addDays(todayIn(production.timezone), 1);
		const results = await sendCalls(production, tomorrow, 'affected', baseUrl(event));
		return { sent: results.length, sentDate: tomorrow };
	}
};
