import { json } from '@sveltejs/kit';
import { config } from '#lib/server/config.ts';
import { buildProblem } from '#lib/problem.ts';
import { loadProductionData, requireProduction } from '#lib/server/repo.ts';
import { getSchedule } from '#lib/server/schedule.ts';
import { todayIn } from '#lib/time.ts';
import type { RequestHandler } from './$types';

/** The exact request Scenecall would send to the solver: handy for debugging and for reuse. */
export const GET: RequestHandler = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	const published = await getSchedule(production.id, 'published');
	const { problem, warnings } = buildProblem(data, {
		timeLimit: config.solverTimeLimit,
		previous:
			published?.placements.map((p) => ({
				task: p.taskId,
				date: p.date,
				start: p.startMinute,
				end: p.endMinute
			})) ?? null,
		freezeBefore: todayIn(production.timezone)
	});
	return json(problem, {
		headers: {
			'content-disposition': `attachment; filename="${production.slug}-problem.json"`,
			'x-scenecall-warnings': String(warnings.length)
		}
	});
};
