import type { RequestEvent } from '@sveltejs/kit';
import { field } from '#lib/util.ts';
import { config } from './config';

/** Absolute base URL for links in messages and feeds. */
export function baseUrl(event: Pick<RequestEvent, 'url'>): string {
	return config.publicUrl ?? event.url.origin;
}

export function str(form: FormData, key: string): string {
	return field(form.get(key)).trim();
}

export function optStr(form: FormData, key: string): string | null {
	const v = str(form, key);
	return v === '' ? null : v;
}

export function int(form: FormData, key: string, fallback: number): number {
	const v = Number(form.get(key));
	return Number.isFinite(v) && field(form.get(key)).trim() !== '' ? Math.round(v) : fallback;
}
