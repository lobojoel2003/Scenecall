import { fail } from '@sveltejs/kit';
import { field } from '#lib/util.ts';
import { cleanName } from '#lib/breakdown.ts';
import { baseUrl, optStr, str } from '#lib/server/http.ts';
import {
	addPerson,
	assignCharacters,
	deletePerson,
	loadProductionData,
	requireProduction,
	rotateToken,
	setCharacterActor,
	updatePerson,
	type PersonInput
} from '#lib/server/repo.ts';
import { KINDS } from '#lib/types.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async (event) => {
	const production = await requireProduction(event.params.slug);
	const data = await loadProductionData(production);
	const conflictCount = new Map<string, number>();
	for (const c of data.conflicts)
		conflictCount.set(c.personId, (conflictCount.get(c.personId) ?? 0) + 1);
	return {
		base: baseUrl(event),
		people: data.people.map((p) => ({
			...p,
			conflicts: conflictCount.get(p.id) ?? 0,
			characters: data.characters.filter((c) => c.personId === p.id).map((c) => c.name)
		})),
		characters: data.characters
	};
};

function personFrom(form: FormData): PersonInput | string {
	const name = str(form, 'name');
	if (!name) return 'Every person needs a name.';
	const email = optStr(form, 'email');
	if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
		return `“${email}” does not look like an email address.`;
	const phone = optStr(form, 'phone');
	if (phone && !/^\+?[\d\s().-]{7,20}$/.test(phone))
		return `“${phone}” does not look like a phone number.`;
	const role = form.get('role') === 'staff' ? 'staff' : 'actor';
	return {
		name,
		email,
		phone,
		role,
		staffKinds:
			role === 'staff'
				? form
						.getAll('staffKinds')
						.map(String)
						.filter((k) => (KINDS as readonly string[]).includes(k))
				: [],
		notifyEmail: form.get('notifyEmail') === 'on',
		notifySms: form.get('notifySms') === 'on'
	};
}

const names = (raw: string) => raw.split(/[,/;]/).map(cleanName).filter(Boolean);

export const actions: Actions = {
	add: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const input = personFrom(form);
		if (typeof input === 'string') return fail(400, { error: input });
		const person = await addPerson(production.id, input);
		const chars = names(str(form, 'characters'));
		if (chars.length) await assignCharacters(production.id, person.id, chars);
		return { saved: `Added ${person.name}.` };
	},
	update: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const input = personFrom(form);
		if (typeof input === 'string') return fail(400, { error: input });
		const id = str(form, 'id');
		await updatePerson(production.id, id, input);
		await assignCharacters(production.id, id, names(str(form, 'characters')));
		return { saved: `Saved ${input.name}.` };
	},
	delete: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deletePerson(production.id, str(await request.formData(), 'id'));
		return { saved: 'Removed.' };
	},
	rotate: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await rotateToken(production.id, str(await request.formData(), 'id'));
		return { saved: 'New private link made. The old link and calendar feed no longer work.' };
	},
	bulk: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const text = str(await request.formData(), 'list');
		let added = 0;
		const problems: string[] = [];
		for (const [i, line] of text.split(/\r?\n/).entries()) {
			if (!line.trim()) continue;
			const parts = line.split(/\t|,(?![^()]*\))/).map((s) => s.trim());
			const [name, ...rest] = parts;
			const email = rest.find((p) => p.includes('@')) ?? null;
			const phone = rest.find((p) => /^\+?[\d\s().-]{7,20}$/.test(p)) ?? null;
			const chars = rest.filter((p) => p !== email && p !== phone).flatMap((p) => names(p));
			if (!name) {
				problems.push(`Line ${i + 1}: no name`);
				continue;
			}
			const person = await addPerson(production.id, {
				name,
				email,
				phone,
				role: 'actor',
				staffKinds: [],
				notifyEmail: true,
				notifySms: Boolean(phone)
			});
			if (chars.length) await assignCharacters(production.id, person.id, chars);
			added++;
		}
		return { saved: `Added ${added} people.${problems.length ? ` ${problems.join('; ')}` : ''}` };
	},
	assign: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		for (const [key, value] of form.entries()) {
			if (!key.startsWith('char:')) continue;
			await setCharacterActor(production.id, key.slice(5), field(value) || null);
		}
		return { saved: 'Casting saved.' };
	}
};
