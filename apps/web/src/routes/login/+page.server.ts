import { fail, redirect } from '@sveltejs/kit';
import { field } from '#lib/util.ts';
import { authRequired, checkPassword, issueSession, SESSION_COOKIE } from '#lib/server/auth.ts';
import type { Actions, PageServerLoad } from './$types';

const safeNext = (next: string | null) =>
	next && next.startsWith('/') && !next.startsWith('//') ? next : '/';

export const load: PageServerLoad = ({ locals, url }) => {
	if (!authRequired() || locals.authed) redirect(303, safeNext(url.searchParams.get('next')));
};

export const actions: Actions = {
	default: async ({ request, cookies, url }) => {
		const form = await request.formData();
		if (!checkPassword(field(form.get('password')))) {
			return fail(400, { error: 'That password is not right.' });
		}
		cookies.set(SESSION_COOKIE, issueSession(), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: 60 * 60 * 24 * 30
		});
		redirect(303, safeNext(url.searchParams.get('next')));
	}
};
