/**
 * Parse a pasted scene breakdown.
 *
 * Two shapes are understood:
 *
 * 1. One scene per line, the scene number, an optional title, a colon and the characters:
 *
 *        1.1 The Court of Theseus: Theseus, Hippolyta, Egeus, Hermia
 *        Act 1, Scene 2 – Quince's house: Quince, Bottom, Flute
 *        II.i: Puck, Fairy, Oberon, Titania
 *
 *    A line that is only `Act 2` sets the act for following `Scene 3: …` lines.
 *
 * 2. A grid copied from a spreadsheet (tab separated): a header row of character names, then
 *    one row per scene with any mark (x, ✓, 1, yes, *) where the character appears.
 */

export interface ParsedScene {
	act: number;
	number: number;
	title: string | null;
	characters: string[];
}

export interface ParseResult {
	scenes: ParsedScene[];
	characters: string[];
	errors: { line: number; message: string }[];
	format: 'lines' | 'grid' | 'empty';
}

const ROMAN: Record<string, number> = { i: 1, v: 5, x: 10, l: 50 };

export function romanToInt(s: string): number | null {
	const t = s.toLowerCase();
	if (!/^[ivxl]+$/.test(t)) return null;
	let total = 0;
	for (let i = 0; i < t.length; i++) {
		const v = ROMAN[t[i]];
		const next = ROMAN[t[i + 1]] ?? 0;
		total += v < next ? -v : v;
	}
	return total > 0 && total < 100 ? total : null;
}

function num(token: string): number | null {
	if (/^\d+$/.test(token)) return Number(token);
	return romanToInt(token);
}

const WORDS: Record<string, number> = {
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
	six: 6,
	seven: 7,
	eight: 8,
	nine: 9,
	ten: 10
};

function numOrWord(token: string): number | null {
	return num(token) ?? WORDS[token.toLowerCase()] ?? null;
}

export function cleanName(raw: string): string {
	return raw
		.replace(/\([^)]*\)\s*$/, '')
		.replace(/^[-*•\s]+/, '')
		.replace(/\s+/g, ' ')
		.trim();
}

function splitNames(list: string): string[] {
	return list
		.split(/[,;/]|\s+&\s+|\s+and\s+/i)
		.map(cleanName)
		.filter(Boolean);
}

/** Match a scene id at the start of a line: `1.2`, `1-2`, `I.ii`, `Act 1, Scene 2`, `Act I Sc. 2`. */
const SCENE_ID =
	/^(?:act\s+)?([0-9]+|[ivxl]+|one|two|three|four|five)\s*(?:[.\-:,]\s*|\s+)(?:scene|sc\.?)?\s*([0-9]+|[ivxl]+)\b\s*[.)]?/i;
const ACT_ONLY =
	/^act\s+([0-9]+|[ivxl]+|one|two|three|four|five|six|seven|eight|nine|ten)\s*:?\s*$/i;
const SCENE_ONLY = /^(?:scene|sc\.?)\s*([0-9]+|[ivxl]+)\b\s*[.)]?/i;
const MARK = /^(x|✓|✔|1|y|yes|\*|•|true)$/i;

export function parseBreakdown(text: string): ParseResult {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	const nonEmpty = lines.filter((l) => l.trim());
	if (!nonEmpty.length) return { scenes: [], characters: [], errors: [], format: 'empty' };
	if (nonEmpty[0].includes('\t') && nonEmpty[0].split('\t').length >= 2) return parseGrid(lines);
	return parseLines(lines);
}

function finalize(
	scenes: ParsedScene[],
	errors: ParseResult['errors'],
	format: ParseResult['format']
): ParseResult {
	const seen = new Map<string, string>();
	const merged = new Map<string, ParsedScene>();
	for (const s of scenes) {
		const chars: string[] = [];
		for (const c of s.characters) {
			const key = c.toLowerCase();
			if (!seen.has(key)) seen.set(key, c);
			const canonical = seen.get(key)!;
			if (!chars.includes(canonical)) chars.push(canonical);
		}
		const id = `${s.act}.${s.number}`;
		const prev = merged.get(id);
		if (prev) {
			for (const c of chars) if (!prev.characters.includes(c)) prev.characters.push(c);
			prev.title ??= s.title;
		} else {
			merged.set(id, { ...s, characters: chars });
		}
	}
	const out = [...merged.values()].sort((a, b) => a.act - b.act || a.number - b.number);
	return { scenes: out, characters: [...seen.values()], errors, format };
}

function parseLines(lines: string[]): ParseResult {
	const scenes: ParsedScene[] = [];
	const errors: ParseResult['errors'] = [];
	let currentAct: number | null = null;
	lines.forEach((raw, i) => {
		const line = raw.trim();
		if (!line || line.startsWith('#')) return;
		const actOnly = ACT_ONLY.exec(line);
		if (actOnly) {
			currentAct = numOrWord(actOnly[1]);
			return;
		}
		let act: number | null = null;
		let number: number | null = null;
		let rest = '';
		const sceneOnly = SCENE_ONLY.exec(line);
		const full = SCENE_ID.exec(line);
		if (sceneOnly && currentAct !== null) {
			act = currentAct;
			number = num(sceneOnly[1]);
			rest = line.slice(sceneOnly[0].length);
		} else if (full) {
			act = numOrWord(full[1]);
			number = num(full[2]);
			rest = line.slice(full[0].length);
		}
		if (act === null || number === null) {
			errors.push({ line: i + 1, message: `Could not find a scene number in “${line}”` });
			return;
		}
		const colon = rest.indexOf(':');
		if (colon === -1) {
			errors.push({ line: i + 1, message: `Missing “:” before the character list in “${line}”` });
			return;
		}
		const title = rest
			.slice(0, colon)
			.replace(/^[\s\-–—,]+|[\s\-–—,]+$/g, '')
			.trim();
		const characters = splitNames(rest.slice(colon + 1));
		if (!characters.length) {
			errors.push({ line: i + 1, message: `No characters listed for scene ${act}.${number}` });
			return;
		}
		scenes.push({ act, number, title: title || null, characters });
	});
	return finalize(scenes, errors, 'lines');
}

function parseGrid(lines: string[]): ParseResult {
	const errors: ParseResult['errors'] = [];
	const rows = lines.map((l) => l.split('\t'));
	const headerIndex = rows.findIndex((r) => r.some((c) => c.trim()));
	const header = rows[headerIndex].map((c) => cleanName(c));
	const scenes: ParsedScene[] = [];
	for (let r = headerIndex + 1; r < rows.length; r++) {
		const row = rows[r];
		if (!row.some((c) => c.trim())) continue;
		const head = row[0].trim();
		const m = SCENE_ID.exec(head);
		const act = m ? numOrWord(m[1]) : null;
		const number = m ? num(m[2]) : null;
		if (!m || act === null || number === null) {
			errors.push({ line: r + 1, message: `Could not find a scene number in “${head}”` });
			continue;
		}
		const title =
			head
				.slice(m[0].length)
				.replace(/^[\s:\-–—]+/, '')
				.trim() || null;
		const characters: string[] = [];
		for (let c = 1; c < row.length; c++) {
			if (MARK.test(row[c].trim()) && header[c]) characters.push(header[c]);
		}
		scenes.push({ act, number, title, characters });
	}
	return finalize(scenes, errors, 'grid');
}

/** Render scenes back into the line format (used to pre-fill the paste box). */
export function formatBreakdown(scenes: ParsedScene[]): string {
	return scenes
		.map((s) => `${s.act}.${s.number}${s.title ? ` ${s.title}` : ''}: ${s.characters.join(', ')}`)
		.join('\n');
}

/** Parse a work-plan cell: `60` = one 60-minute session, `45x2` = two 45-minute sessions. */
export function parseWorkCell(raw: string): { minutes: number; sessions: number } | null {
	const t = raw.trim().toLowerCase();
	if (t === '' || t === '0' || t === '-') return { minutes: 0, sessions: 1 };
	const m = /^(\d{1,3})\s*(?:min)?\s*(?:[x×*]\s*(\d{1,2}))?$/.exec(t);
	if (!m) return null;
	const minutes = Number(m[1]);
	const sessions = m[2] ? Number(m[2]) : 1;
	if (minutes < 5 || minutes > 720 || sessions < 1 || sessions > 20) return null;
	return { minutes, sessions };
}

export function formatWorkCell(item: { minutes: number; sessions: number } | undefined): string {
	if (!item) return '';
	return item.sessions > 1 ? `${item.minutes}×${item.sessions}` : String(item.minutes);
}
