import { authRequired } from '#lib/server/auth.ts';
import { build } from '#lib/server/config.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({
	build: { version: build.version, full: build.full },
	authRequired: authRequired(),
	authed: locals.authed
});
