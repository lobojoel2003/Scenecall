import { json } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
	try {
		await db()`select 1`;
		return json({ status: 'ok', database: 'ok' });
	} catch (e) {
		return json({ status: 'error', database: (e as Error).message }, { status: 503 });
	}
};
