import { requireProduction } from '#lib/server/repo.ts';
import { db } from '#lib/server/db.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const [counts] = await db()<
		{
			people: number;
			scenes: number;
			days: number;
			draft: number;
			published: number;
			firstDay: string | null;
			lastDay: string | null;
		}[]
	>`select
		(select count(*)::int from people where production_id = ${production.id}) as people,
		(select count(*)::int from scenes where production_id = ${production.id}) as scenes,
		(select count(*)::int from rehearsal_days where production_id = ${production.id}) as days,
		(select count(*)::int from schedules where production_id = ${production.id} and status = 'draft') as draft,
		(select count(*)::int from schedules where production_id = ${production.id} and status = 'published') as published,
		(select min(date)::text from rehearsal_days where production_id = ${production.id}) as first_day,
		(select max(date)::text from rehearsal_days where production_id = ${production.id}) as last_day`;
	return { production, counts };
};
