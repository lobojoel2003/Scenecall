import { building } from '$app/env';
import { redirect } from '@sveltejs/kit';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';
import { authRequired, isPublicPath, SESSION_COOKIE, validSession } from '#lib/server/auth.ts';
import { build, config } from '#lib/server/config.ts';
import { db, migrate } from '#lib/server/db.ts';
import { createDemo } from '#lib/server/demo.ts';

export const init: ServerInit = async () => {
	if (building) return;
	if (config.migrateOnStart) {
		const applied = await migrate();
		if (applied.length) console.log(`[scenecall] applied migrations: ${applied.join(', ')}`);
	}
	if (config.seedDemo) {
		const [{ n }] = await db()<{ n: number }[]>`select count(*)::int as n from productions`;
		if (n === 0) console.log(`[scenecall] created demo production /p/${await createDemo()}`);
	}
	console.log(`[scenecall] web ${build.full} ready; solver at ${config.solverUrl}`);
};

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.authed = !authRequired() || validSession(event.cookies.get(SESSION_COOKIE));
	if (!event.locals.authed && !isPublicPath(event.url.pathname)) {
		const next = encodeURIComponent(event.url.pathname + event.url.search);
		redirect(303, `/login?next=${next}`);
	}
	const response = await resolve(event);
	response.headers.set('x-content-type-options', 'nosniff');
	response.headers.set('referrer-policy', 'same-origin');
	if (!event.url.pathname.startsWith('/ical/')) response.headers.set('x-frame-options', 'DENY');
	return response;
};
