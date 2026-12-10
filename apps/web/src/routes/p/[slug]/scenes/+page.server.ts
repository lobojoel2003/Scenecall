import { fail } from '@sveltejs/kit';
import { field } from '#lib/util.ts';
import { parseBreakdown, parseWorkCell } from '#lib/breakdown.ts';
import { int, optStr, str } from '#lib/server/http.ts';
import {
	addCharacter,
	addRun,
	addScene,
	deleteCharacter,
	deleteScene,
	deleteWorkItem,
	importBreakdown,
	loadProductionData,
	requireProduction,
	saveGrid,
	saveWorkPlan,
	type WorkCell
} from '#lib/server/repo.ts';
import { SCENE_KINDS, type Kind } from '#lib/types.ts';
import type { Actions, PageServerLoad } from './$types';

const DEFAULTS = { blocking: 60, work: 45 };

export const load: PageServerLoad = async ({ params }) => {
	const production = await requireProduction(params.slug);
	const data = await loadProductionData(production);
	return {
		scenes: data.scenes,
		characters: data.characters,
		sceneCharacters: data.sceneCharacters,
		workItems: data.workItems,
		people: data.people.map((p) => ({ id: p.id, name: p.name }))
	};
};

export const actions: Actions = {
	import: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const text = str(form, 'breakdown');
		const parsed = parseBreakdown(text);
		if (!parsed.scenes.length) {
			return fail(400, {
				importError: parsed.errors[0]?.message ?? 'Paste at least one scene.',
				breakdown: text
			});
		}
		const mode = form.get('mode') === 'replace' ? 'replace' : 'merge';
		const res = await importBreakdown(production.id, parsed.scenes, mode, DEFAULTS);
		return {
			imported: `Imported ${res.scenes} scenes and ${res.characters} new characters.${
				parsed.errors.length ? ` Skipped ${parsed.errors.length} lines that did not parse.` : ''
			}`
		};
	},
	grid: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const pairs = form
			.getAll('cell')
			.map(String)
			.map((v) => {
				const [sceneId, characterId] = v.split('|');
				return { sceneId, characterId };
			});
		await saveGrid(production.id, pairs);
		return { saved: 'Scene breakdown saved.' };
	},
	work: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const cells: WorkCell[] = [];
		const bad: string[] = [];
		for (const [key, value] of form.entries()) {
			const m = /^w\|([^|]+)\|(\w+)$/.exec(key);
			if (!m || !(SCENE_KINDS as readonly string[]).includes(m[2])) continue;
			const parsed = parseWorkCell(field(value));
			if (!parsed) {
				bad.push(field(value));
				continue;
			}
			cells.push({ sceneId: m[1], kind: m[2] as Kind, ...parsed });
		}
		if (bad.length)
			return fail(400, { workError: `Could not read “${bad[0]}”. Use minutes, like 60 or 45×2.` });
		await saveWorkPlan(production.id, cells);
		return { saved: 'Work plan saved.' };
	},
	addRun: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const minutes = int(form, 'minutes', 0);
		if (minutes < 15 || minutes > 720)
			return fail(400, { runError: 'A run needs 15 to 720 minutes.' });
		const act = str(form, 'act') ? int(form, 'act', 0) || null : null;
		await addRun(production.id, {
			label: optStr(form, 'label'),
			act,
			minutes,
			sessions: Math.min(20, Math.max(1, int(form, 'sessions', 1)))
		});
		return { saved: 'Run-through added.' };
	},
	deleteItem: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deleteWorkItem(production.id, str(await request.formData(), 'id'));
	},
	addScene: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const form = await request.formData();
		const act = int(form, 'act', 0);
		const number = int(form, 'number', 0);
		if (act < 1 || number < 1)
			return fail(400, { sceneError: 'Act and scene must be positive numbers.' });
		await addScene(production.id, { act, number, title: optStr(form, 'title') }, DEFAULTS);
	},
	deleteScene: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deleteScene(production.id, str(await request.formData(), 'id'));
	},
	addCharacter: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		const name = str(await request.formData(), 'name');
		if (!name) return fail(400, { sceneError: 'Give the character a name.' });
		await addCharacter(production.id, name);
	},
	deleteCharacter: async ({ params, request }) => {
		const production = await requireProduction(params.slug);
		await deleteCharacter(production.id, str(await request.formData(), 'id'));
	}
};
