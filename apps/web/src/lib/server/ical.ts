/** RFC 5545 calendar feeds for actors (their calls) and for the whole production. */
import type { PersonCall } from '../calls';
import { fmtTime, zonedToUtc } from '../time';
import type { Placement, TaskInfo } from '../types';

export interface IcsEvent {
	uid: string;
	start: Date;
	end: Date;
	summary: string;
	description?: string;
	location?: string | null;
}

function stamp(d: Date): string {
	return d
		.toISOString()
		.replace(/[-:]/g, '')
		.replace(/\.\d{3}/, '');
}

function escape(text: string): string {
	return text
		.replace(/\\/g, '\\\\')
		.replace(/;/g, '\\;')
		.replace(/,/g, '\\,')
		.replace(/\r?\n/g, '\\n');
}

/** Fold lines longer than 75 octets, as the spec requires. */
function fold(line: string): string {
	const bytes = new TextEncoder().encode(line);
	if (bytes.length <= 75) return line;
	const out: string[] = [];
	let current = '';
	let size = 0;
	for (const ch of line) {
		const n = new TextEncoder().encode(ch).length;
		if (size + n > (out.length ? 74 : 75)) {
			out.push(current);
			current = '';
			size = 0;
		}
		current += ch;
		size += n;
	}
	out.push(current);
	return out.join('\r\n ');
}

export function renderCalendar(name: string, events: IcsEvent[], now: Date = new Date()): string {
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Scenecall//Rehearsal calls//EN',
		'CALSCALE:GREGORIAN',
		'METHOD:PUBLISH',
		`X-WR-CALNAME:${escape(name)}`,
		'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
		'X-PUBLISHED-TTL:PT1H'
	];
	for (const e of events) {
		lines.push(
			'BEGIN:VEVENT',
			`UID:${e.uid}`,
			`DTSTAMP:${stamp(now)}`,
			`DTSTART:${stamp(e.start)}`,
			`DTEND:${stamp(e.end)}`,
			`SUMMARY:${escape(e.summary)}`
		);
		if (e.description) lines.push(`DESCRIPTION:${escape(e.description)}`);
		if (e.location) lines.push(`LOCATION:${escape(e.location)}`);
		lines.push('END:VEVENT');
	}
	lines.push('END:VCALENDAR');
	return lines.map(fold).join('\r\n') + '\r\n';
}

export function personEvents(
	production: { name: string; venue: string | null; timezone: string },
	calls: PersonCall[]
): IcsEvent[] {
	return calls.map((c) => ({
		uid: `call-${c.personId}-${c.date}@scenecall`,
		start: zonedToUtc(c.date, c.call, production.timezone),
		end: zonedToUtc(c.date, c.release, production.timezone),
		summary: `Rehearsal: ${production.name}`,
		description: c.items.map((i) => `${fmtTime(i.start)} ${i.label}`).join('\n'),
		location: production.venue
	}));
}

export function productionEvents(
	production: { name: string; venue: string | null; timezone: string },
	placements: Placement[],
	labels: Record<string, TaskInfo>,
	names: Map<string, string>
): IcsEvent[] {
	return placements.map((p) => ({
		uid: `task-${p.taskId}@scenecall`,
		start: zonedToUtc(p.date, p.startMinute, production.timezone),
		end: zonedToUtc(p.date, p.endMinute, production.timezone),
		summary: labels[p.taskId]?.label ?? p.taskId,
		description: `Called: ${p.people.map((id) => names.get(id) ?? '?').join(', ')}`,
		location: production.venue
	}));
}
