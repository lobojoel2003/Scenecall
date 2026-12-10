import { error, json } from '@sveltejs/kit';
import { timingSafeEqual } from 'node:crypto';
import { config } from '#lib/server/config.ts';
import { db } from '#lib/server/db.ts';
import { baseUrl } from '#lib/server/http.ts';
import { sendCalls } from '#lib/server/notify.ts';
import { addDays, todayIn } from '#lib/time.ts';
import type { Production } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/**
 * Send tomorrow's calls for every production with a published schedule, to the people whose
 * call changed since they were last told. Call it once a day from cron or a scheduler:
 *
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://scenecall.example.org/api/cron/calls
 */
export const POST: RequestHandler = async (event) => {
	if (!config.cronSecret) error(404, 'Set CRON_SECRET to enable scheduled calls.');
	const given = Buffer.from(event.request.headers.get('authorization') ?? '');
	const expected = Buffer.from(`Bearer ${config.cronSecret}`);
	if (given.length !== expected.length || !timingSafeEqual(given, expected))
		error(401, 'Bad token.');
	const productions = await db()<Production[]>`
		select p.* from productions p
		where exists (select 1 from schedules s where s.production_id = p.id and s.status = 'published')`;
	const results = [];
	for (const p of productions) {
		const date = addDays(todayIn(p.timezone), 1);
		const sent = await sendCalls(p, date, 'affected', baseUrl(event));
		results.push({ production: p.slug, date, messages: sent.length });
	}
	return json({ ok: true, results });
};
