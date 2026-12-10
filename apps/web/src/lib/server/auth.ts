/**
 * Optional single-password protection for the stage-management pages. Actors never log in:
 * their personal links (/c/<token>) and calendar feeds carry an unguessable token instead.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config';

export const SESSION_COOKIE = 'scenecall_session';

const sign = (value: string) =>
	createHmac('sha256', config.sessionSecret).update(value).digest('base64url');

export function authRequired(): boolean {
	return Boolean(config.adminPassword);
}

export function checkPassword(password: string): boolean {
	const expected = Buffer.from(config.adminPassword ?? '');
	const given = Buffer.from(password);
	return (
		expected.length > 0 && expected.length === given.length && timingSafeEqual(expected, given)
	);
}

export function issueSession(now = Date.now()): string {
	const payload = `admin.${now}`;
	return `${payload}.${sign(payload)}`;
}

export function validSession(cookie: string | undefined, maxAgeDays = 30): boolean {
	if (!cookie) return false;
	const i = cookie.lastIndexOf('.');
	if (i < 0) return false;
	const payload = cookie.slice(0, i);
	const sig = Buffer.from(cookie.slice(i + 1));
	const expected = Buffer.from(sign(payload));
	if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return false;
	const issued = Number(payload.split('.')[1]);
	return Number.isFinite(issued) && Date.now() - issued < maxAgeDays * 86_400_000;
}

/** Paths anyone may open: actor pages, calendar feeds, health checks and static assets. */
export function isPublicPath(pathname: string): boolean {
	return (
		pathname === '/login' ||
		pathname.startsWith('/c/') ||
		pathname.startsWith('/ical/') ||
		pathname.startsWith('/api/health') ||
		pathname.startsWith('/api/version') ||
		pathname.startsWith('/api/cron/') ||
		pathname.startsWith('/_app/') ||
		pathname === '/favicon.svg' ||
		pathname === '/robots.txt'
	);
}
