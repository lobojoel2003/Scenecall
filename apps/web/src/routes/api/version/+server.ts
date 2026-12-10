import { json } from '@sveltejs/kit';
import { build } from '#lib/server/config.ts';
import { solverVersion } from '#lib/server/solver.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () =>
	json({
		name: 'scenecall-web',
		version: build.version,
		build: build.build,
		commit: build.commit,
		full_version: build.full,
		solver: await solverVersion()
	});
