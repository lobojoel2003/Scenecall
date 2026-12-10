/**
 * A complete demo production: A Midsummer Night's Dream with songs and dances, 26 actors,
 * 3 staff, a seven-week calendar starting tomorrow, and conflicts that create real trade-offs.
 * Names are fictional. Everything is deterministic for a given start date.
 */
import { addDays, todayIn, weekday } from '../time';
import type { Kind } from '../types';
import { db, type Sql } from './db';
import { createProduction, slugify, token } from './repo';

const CAST: [character: string, actor: string][] = [
	['Theseus', 'Daniel Okoye'],
	['Hippolyta', 'Sofia Marquez'],
	['Egeus', 'Gerald Pike'],
	['Philostrate', 'Owen Castillo'],
	['Hermia', 'Maya Chen'],
	['Lysander', 'Jamal Rivers'],
	['Demetrius', 'Ethan Novak'],
	['Helena', 'Clara Whitfield'],
	['Quince', 'Ruth Abernathy'],
	['Bottom', 'Marcus Bell'],
	['Flute', 'Leo Takahashi'],
	['Snout', 'Dev Malhotra'],
	['Snug', 'Sam Kowalski'],
	['Starveling', 'Bea Lindqvist'],
	['Oberon', 'Isaac Mensah'],
	['Titania', 'Grace Okafor'],
	['Puck', 'Juniper Hale'],
	['Peaseblossom', 'Ava Romano'],
	['Cobweb', 'Noah Fitzgerald'],
	['Moth', 'Zara Haddad'],
	['Mustardseed', 'Felix Moreau'],
	['First Fairy', 'Lily Park'],
	['Fairy Chorus 1', 'Priya Natarajan'],
	['Fairy Chorus 2', 'Tomás Ortega'],
	['Fairy Chorus 3', 'Hana Sato'],
	['Fairy Chorus 4', 'Rosa Delgado']
];

const STAFF: [name: string, kinds: Kind[]][] = [
	['Elena Vasquez', ['blocking', 'work', 'run']],
	['Martin Graves', ['music']],
	['Nadia Petrova', ['choreography']]
];

const COURT = ['Theseus', 'Hippolyta', 'Egeus', 'Philostrate'];
const LOVERS = ['Hermia', 'Lysander', 'Demetrius', 'Helena'];
const MECHS = ['Quince', 'Bottom', 'Flute', 'Snout', 'Snug', 'Starveling'];
const ATTENDANTS = ['Peaseblossom', 'Cobweb', 'Moth', 'Mustardseed'];
const CHORUS = ['Fairy Chorus 1', 'Fairy Chorus 2', 'Fairy Chorus 3', 'Fairy Chorus 4'];

/** The scene breakdown, in the same text format stage managers paste. */
export const DEMO_BREAKDOWN = `1.1 Theseus's palace: ${[...COURT, ...LOVERS].join(', ')}
1.2 Quince's house: ${MECHS.join(', ')}
2.1 A wood near Athens: Puck, First Fairy, Oberon, Titania, Demetrius, Helena, ${CHORUS.join(', ')}
2.2 Titania's bower: Titania, ${ATTENDANTS.join(', ')}, First Fairy, Oberon, ${LOVERS.join(', ')}, ${CHORUS.join(', ')}
3.1 The rehearsal in the wood: ${MECHS.join(', ')}, Puck, Titania, ${ATTENDANTS.join(', ')}
3.2 The lovers' quarrel: Oberon, Puck, ${LOVERS.join(', ')}
4.1 The awakening: Titania, Bottom, ${ATTENDANTS.join(', ')}, Oberon, Puck, Theseus, Hippolyta, Egeus, ${LOVERS.join(', ')}, ${CHORUS.join(', ')}
4.2 Bottom returns: ${MECHS.join(', ')}
5.1 Pyramus and Thisbe: ${CAST.map(([c]) => c).join(', ')}`;

/** Per scene: [minutes, sessions] for blocking, work-through, music and choreography. */
type Plan = [
	blocking: number,
	work: [number, number],
	music: [number, number],
	choreo: [number, number]
];
const WORK: Record<string, Plan> = {
	'1.1': [90, [60, 2], [0, 0], [0, 0]],
	'1.2': [60, [45, 2], [0, 0], [0, 0]],
	'2.1': [75, [60, 2], [0, 0], [60, 2]],
	'2.2': [75, [60, 2], [45, 2], [45, 2]],
	'3.1': [90, [60, 2], [30, 2], [0, 0]],
	'3.2': [90, [60, 2], [0, 0], [0, 0]],
	'4.1': [75, [45, 2], [0, 0], [45, 1]],
	'4.2': [45, [30, 2], [0, 0], [0, 0]],
	'5.1': [120, [90, 2], [45, 2], [60, 2]]
};

function mulberry32(seed: number) {
	let a = seed;
	return () => {
		a |= 0;
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface DemoOptions {
	start?: string;
	name?: string;
	timezone?: string;
}

export async function createDemo(opts: DemoOptions = {}, sql: Sql = db()): Promise<string> {
	const timezone = opts.timezone ?? 'America/New_York';
	const start = opts.start ?? addDays(todayIn(timezone), 1);
	const weeks = 7;
	const end = addDays(start, weeks * 7 - 1);
	const production = await createProduction(
		{
			name: opts.name ?? "A Midsummer Night's Dream",
			venue: 'Riverside Community Playhouse',
			timezone,
			opening: addDays(end, 5)
		},
		sql
	);
	const pid = production.id;
	const runsFrom = addDays(start, 28);

	await sql.begin(async (tx) => {
		// Calendar: Mon, Tue, Thu evenings and Saturday daytimes (two rooms on Saturdays).
		const days: string[] = [];
		for (let d = start; d <= end; d = addDays(d, 1)) {
			const wd = weekday(d);
			if (wd === 0 || wd === 1 || wd === 3) {
				await tx`insert into rehearsal_days (production_id, date, start_minute, end_minute, spaces)
					values (${pid}, ${d}, 1140, 1320, 1)`;
				days.push(d);
			} else if (wd === 5) {
				await tx`insert into rehearsal_days (production_id, date, start_minute, end_minute, spaces, note)
					values (${pid}, ${d}, 600, 960, 2, 'Saturday: two rooms')`;
				days.push(d);
			}
		}

		// People and characters.
		const personByCharacter = new Map<string, string>();
		const personByName = new Map<string, string>();
		let position = 0;
		for (const [character, actor] of CAST) {
			const first = slugify(actor.split(' ')[0]);
			const [p] = await tx<{ id: string }[]>`
				insert into people (production_id, name, email, phone, role, token, conflicts_submitted_at)
				values (${pid}, ${actor}, ${`${first}@example.com`}, ${`+1555010${String(position).padStart(4, '0')}`},
					'actor', ${token()}, ${actor === 'Felix Moreau' ? null : new Date()})
				returning id`;
			personByCharacter.set(character, p.id);
			personByName.set(actor, p.id);
			await tx`insert into characters (production_id, name, person_id, position)
				values (${pid}, ${character}, ${p.id}, ${position++})`;
		}
		for (const [name, kinds] of STAFF) {
			const first = slugify(name.split(' ')[0]);
			const [p] = await tx<{ id: string }[]>`
				insert into people (production_id, name, email, role, staff_kinds, token, conflicts_submitted_at)
				values (${pid}, ${name}, ${`${first}@example.com`}, 'staff', ${kinds}, ${token()}, ${new Date()})
				returning id`;
			personByName.set(name, p.id);
		}

		// Scenes, breakdown and work plan.
		const charId = new Map(
			(
				await tx<
					{ id: string; name: string }[]
				>`select id, name from characters where production_id = ${pid}`
			).map((c) => [c.name, c.id])
		);
		for (const line of DEMO_BREAKDOWN.split('\n')) {
			const m = /^(\d+)\.(\d+) ([^:]+): (.*)$/.exec(line)!;
			const [act, number, title, names] = [Number(m[1]), Number(m[2]), m[3], m[4].split(', ')];
			const [scene] = await tx<{ id: string }[]>`
				insert into scenes (production_id, act, number, title) values (${pid}, ${act}, ${number}, ${title})
				returning id`;
			for (const n of names) {
				await tx`insert into scene_characters (scene_id, character_id) values (${scene.id}, ${charId.get(n)!})`;
			}
			const [blocking, work, music, choreo] = WORK[`${act}.${number}`];
			const items: [Kind, number, number][] = [
				['blocking', blocking, 1],
				['work', ...work],
				['music', ...music],
				['choreography', ...choreo]
			];
			for (const [kind, minutes, sessions] of items) {
				if (!minutes) continue;
				await tx`insert into work_items (production_id, scene_id, kind, minutes, sessions)
					values (${pid}, ${scene.id}, ${kind}, ${minutes}, ${sessions})`;
			}
		}
		await tx`insert into work_items (production_id, kind, label, minutes, sessions, weight, position)
			values (${pid}, 'run', 'Full run-through', 180, 3, 2, 100)`;

		// Rules beyond the defaults every production starts with.
		await tx`insert into rules (production_id, template, params, hard, position) values
			(${pid}, 'window', ${JSON.stringify({ kind: 'run', notBefore: runsFrom, notAfter: null })}::text::jsonb, true, 5),
			(${pid}, 'window', ${JSON.stringify({ kind: 'choreography', notBefore: addDays(start, 7), notAfter: null })}::text::jsonb, true, 6),
			(${pid}, 'daily_cap', ${JSON.stringify({ minutes: 240 })}::text::jsonb, true, 7)`;

		// Conflicts: a few stories, plus scattered everyday ones.
		const rand = mulberry32(20_270_111);
		const add = async (name: string, date: string, start?: number, end?: number, note?: string) => {
			await tx`insert into conflicts (person_id, date, start_minute, end_minute, note)
				values (${personByName.get(name)!}, ${date}, ${start ?? null}, ${end ?? null}, ${note ?? null})`;
		};
		const saturdays = days.filter((d) => weekday(d) === 5);
		const runSaturdays = saturdays.filter((d) => d >= runsFrom);
		for (const d of days) {
			if (d < addDays(start, 11)) await add('Marcus Bell', d, undefined, undefined, 'Work trip');
			if (weekday(d) === 1) await add('Jamal Rivers', d, 1140, 1200, 'Class until 8pm');
			if (weekday(d) === 3 && d >= addDays(start, 7) && d < addDays(start, 28))
				await add('Maya Chen', d, undefined, undefined, 'Night shift');
		}
		// Priya works the first run Saturday; Grace is at a wedding on the second Saturday.
		if (runSaturdays.length)
			await add('Priya Natarajan', runSaturdays[0], undefined, undefined, 'Bakery shift');
		if (saturdays.length > 1)
			await add('Grace Okafor', saturdays[1], undefined, undefined, 'Sister’s wedding');
		const everyday = CAST.map(([, actor]) => actor).filter(
			(a) => !['Marcus Bell', 'Felix Moreau', 'Priya Natarajan', 'Grace Okafor'].includes(a)
		);
		const notes = [
			'Dentist',
			'Family dinner',
			'Work late',
			'Parent-teacher night',
			'Concert tickets',
			'Travel'
		];
		for (const actor of everyday) {
			for (const d of days) {
				if (runSaturdays.includes(d)) continue;
				const r = rand();
				const note = notes[Math.floor(rand() * notes.length)];
				if (r < 0.05) await add(actor, d, undefined, undefined, note);
				else if (r < 0.08) {
					const [from, to] = weekday(d) === 5 ? [600, 780] : [1140, 1230];
					await add(actor, d, from, to, note);
				}
			}
		}
	});
	return production.slug;
}
