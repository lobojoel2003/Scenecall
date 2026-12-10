/** Date and time helpers. Dates are `YYYY-MM-DD`; times are minutes after midnight. */

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = [
	'Sunday',
	'Monday',
	'Tuesday',
	'Wednesday',
	'Thursday',
	'Friday',
	'Saturday'
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Parse `YYYY-MM-DD` as a UTC date (never shifted by the local time zone). */
export function parseDate(date: string): Date {
	const [y, m, d] = date.split('-').map(Number);
	return new Date(Date.UTC(y, m - 1, d));
}

export function isoDate(d: Date): string {
	return d.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
	const d = parseDate(date);
	d.setUTCDate(d.getUTCDate() + days);
	return isoDate(d);
}

/** 0 = Monday ... 6 = Sunday (matches Python's `date.weekday()`). */
export function weekday(date: string): number {
	return (parseDate(date).getUTCDay() + 6) % 7;
}

export function daysBetween(a: string, b: string): number {
	return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
	return addDays(date, -weekday(date));
}

export function fmtDate(date: string, opts: { long?: boolean; year?: boolean } = {}): string {
	const d = parseDate(date);
	const wd = (opts.long ? WEEKDAYS_LONG : WEEKDAYS)[d.getUTCDay()];
	const base = `${wd} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
	return opts.year ? `${base} ${d.getUTCFullYear()}` : base;
}

export function fmtMonthDay(date: string): string {
	const d = parseDate(date);
	return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function fmtTime(minute: number): string {
	const h = Math.floor(minute / 60);
	const m = minute % 60;
	const suffix = h < 12 || h === 24 ? 'am' : 'pm';
	const h12 = h % 12 || 12;
	return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}

export function fmtRange(start: number, end: number): string {
	return `${fmtTime(start)} – ${fmtTime(end)}`;
}

export function fmtDuration(minutes: number): string {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	if (!h) return `${m} min`;
	return m ? `${h} h ${m} min` : `${h} h`;
}

/** `HH:MM` for <input type="time">. */
export function toHHMM(minute: number): string {
	return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

export function fromHHMM(value: string): number | null {
	const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
	return h * 60 + min;
}

/** Offset of `tz` from UTC at the instant `utcMs`, in minutes. */
function tzOffset(utcMs: number, tz: string): number {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: tz,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	}).formatToParts(new Date(utcMs));
	const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
	const asUtc = Date.UTC(
		get('year'),
		get('month') - 1,
		get('day'),
		get('hour'),
		get('minute'),
		get('second')
	);
	return Math.round((asUtc - utcMs) / 60_000);
}

/** The UTC instant of local wall-clock time `minute` on `date` in time zone `tz`. */
export function zonedToUtc(date: string, minute: number, tz: string): Date {
	const [y, m, d] = date.split('-').map(Number);
	const guess = Date.UTC(y, m - 1, d, 0, minute);
	const first = tzOffset(guess, tz);
	let utc = guess - first * 60_000;
	const second = tzOffset(utc, tz);
	if (second !== first) utc = guess - second * 60_000;
	return new Date(utc);
}

/** Today's date in time zone `tz`. */
export function todayIn(tz: string, now: Date = new Date()): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone: tz,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);
}

export function isValidTimeZone(tz: string): boolean {
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}
