/**
 * Sending calls. Email goes over SMTP (SMTP_URL), SMS through Twilio (TWILIO_*). When neither is
 * configured for a person, the message is kept in the production's outbox so nothing is lost and
 * the stage manager can copy it.
 */
import nodemailer, { type Transporter } from 'nodemailer';
import { callSignature, callsOn, type PersonCall } from '../calls';
import { fmtDate, fmtRange, fmtTime } from '../time';
import type { Person, Production } from '../types';
import { config } from './config';
import { db, type Sql } from './db';
import { getSchedule } from './schedule';

let transport: Transporter | undefined;

export function channels() {
	return {
		email: Boolean(config.smtpUrl),
		sms: Boolean(config.twilioSid && config.twilioToken && config.twilioFrom)
	};
}

export interface Message {
	subject: string;
	text: string;
	sms: string;
}

export function composeCall(
	production: Pick<Production, 'name' | 'venue'>,
	person: Pick<Person, 'name' | 'token'>,
	date: string,
	call: PersonCall | undefined,
	baseUrl: string,
	replaces: boolean
): Message {
	const first = person.name.split(' ')[0];
	const links = [
		`Your calendar: ${baseUrl}/ical/${person.token}.ics`,
		`Update your conflicts: ${baseUrl}/c/${person.token}`
	];
	if (!call) {
		return {
			subject: `Not called ${fmtDate(date)} · ${production.name}`,
			text: [
				`Hi ${first},`,
				'',
				`Change of plan: you are no longer called for ${production.name} on ${fmtDate(date, { long: true })}.`,
				'',
				...links,
				'',
				'Sent by Scenecall'
			].join('\n'),
			sms: `${production.name}: change of plan, you are no longer called on ${fmtDate(date)}.`
		};
	}
	const where = production.venue ? ` at ${production.venue}` : '';
	const lines = call.items.map((i) => `  ${fmtTime(i.start).padStart(8)}  ${i.label}`);
	return {
		subject: `${replaces ? 'Updated call' : 'Call'} ${fmtDate(date)} ${fmtTime(call.call)} · ${production.name}`,
		text: [
			`Hi ${first},`,
			'',
			`You are called for ${production.name} on ${fmtDate(date, { long: true })}${where}.`,
			`Call ${fmtTime(call.call)}, release ${fmtTime(call.release)}.`,
			'',
			...lines,
			'',
			...(replaces ? ['This replaces the call you had for this date.', ''] : []),
			...links,
			'',
			'Sent by Scenecall'
		].join('\n'),
		sms: `${production.name}: ${replaces ? 'UPDATED call' : 'call'} ${fmtDate(date)} ${fmtRange(call.call, call.release)}${where}. ${call.items
			.map((i) => i.label)
			.join('; ')}`.slice(0, 300)
	};
}

async function sendEmail(to: string, msg: Message): Promise<void> {
	transport ??= nodemailer.createTransport(config.smtpUrl);
	await transport.sendMail({ from: config.mailFrom, to, subject: msg.subject, text: msg.text });
}

async function sendSms(to: string, body: string): Promise<void> {
	const sid = config.twilioSid!;
	const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
		method: 'POST',
		headers: {
			authorization: `Basic ${Buffer.from(`${sid}:${config.twilioToken}`).toString('base64')}`,
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams({ To: to, From: config.twilioFrom!, Body: body }),
		signal: AbortSignal.timeout(10_000)
	});
	if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export interface Delivery {
	personId: string;
	name: string;
	channel: 'email' | 'sms' | 'outbox';
	status: 'sent' | 'logged' | 'failed';
	error?: string;
}

async function deliver(
	production: Production,
	person: Person,
	date: string,
	msg: Message,
	sql: Sql
): Promise<Delivery[]> {
	const out: Delivery[] = [];
	const ch = channels();
	const attempts: { channel: 'email' | 'sms'; to: string }[] = [];
	if (ch.email && person.notifyEmail && person.email)
		attempts.push({ channel: 'email', to: person.email });
	if (ch.sms && person.notifySms && person.phone)
		attempts.push({ channel: 'sms', to: person.phone });
	for (const a of attempts) {
		let status: Delivery['status'] = 'sent';
		let error: string | undefined;
		try {
			if (a.channel === 'email') await sendEmail(a.to, msg);
			else await sendSms(a.to, msg.sms);
		} catch (e) {
			status = 'failed';
			error = (e as Error).message;
		}
		await sql`insert into notifications (production_id, person_id, channel, recipient, subject, body, status, error, call_date)
			values (${production.id}, ${person.id}, ${a.channel}, ${a.to}, ${msg.subject},
				${a.channel === 'sms' ? msg.sms : msg.text}, ${status}, ${error ?? null}, ${date})`;
		out.push({ personId: person.id, name: person.name, channel: a.channel, status, error });
	}
	if (!attempts.length) {
		await sql`insert into notifications (production_id, person_id, channel, recipient, subject, body, status, call_date)
			values (${production.id}, ${person.id}, 'outbox', ${person.email ?? person.phone ?? null},
				${msg.subject}, ${msg.text}, 'logged', ${date})`;
		out.push({ personId: person.id, name: person.name, channel: 'outbox', status: 'logged' });
	}
	return out;
}

export interface CallStatus {
	person: Person;
	call: PersonCall | undefined;
	signature: string;
	lastSent: string | null;
	sentAt: Date | null;
	changed: boolean;
}

/** Everyone's call for `date` from the published schedule, with what they were last sent. */
export async function callStatus(
	production: Production,
	date: string,
	sql: Sql = db()
): Promise<CallStatus[]> {
	const published = await getSchedule(production.id, 'published', sql);
	const calls = published
		? callsOn(date, published.placements, published.labels)
		: new Map<string, PersonCall>();
	const people = await sql<
		Person[]
	>`select * from people where production_id = ${production.id} order by name`;
	const snaps = await sql<{ personId: string; signature: string; sentAt: Date }[]>`
		select s.person_id, s.signature, s.sent_at from call_snapshots s
		join people p on p.id = s.person_id where p.production_id = ${production.id} and s.date = ${date}`;
	const snapBy = new Map(snaps.map((s) => [s.personId, s]));
	return people
		.map((person) => {
			const call = calls.get(person.id);
			const signature = callSignature(call);
			const snap = snapBy.get(person.id);
			const lastSent = snap?.signature ?? null;
			return {
				person,
				call,
				signature,
				lastSent,
				sentAt: snap?.sentAt ?? null,
				changed: signature !== (lastSent ?? 'none')
			};
		})
		.filter((s) => s.call || s.lastSent)
		.sort(
			(a, b) =>
				(a.call?.call ?? 9999) - (b.call?.call ?? 9999) ||
				a.person.name.localeCompare(b.person.name)
		);
}

/**
 * Send the call for `date`. In `affected` mode only people whose call differs from what they
 * were last sent hear from us, which is what makes repairs quiet for everyone else.
 */
export async function sendCalls(
	production: Production,
	date: string,
	mode: 'affected' | 'all',
	baseUrl: string,
	sql: Sql = db()
): Promise<Delivery[]> {
	const statuses = await callStatus(production, date, sql);
	const targets = statuses.filter((s) => (mode === 'all' ? s.call || s.changed : s.changed));
	const results: Delivery[] = [];
	for (const s of targets) {
		const msg = composeCall(production, s.person, date, s.call, baseUrl, s.lastSent !== null);
		results.push(...(await deliver(production, s.person, date, msg, sql)));
		await sql`insert into call_snapshots (person_id, date, signature) values (${s.person.id}, ${date}, ${s.signature})
			on conflict (person_id, date) do update set signature = excluded.signature, sent_at = now()`;
	}
	return results;
}

export async function recentNotifications(productionId: string, limit = 30, sql: Sql = db()) {
	return sql<
		{
			id: string;
			personName: string | null;
			channel: string;
			recipient: string | null;
			subject: string | null;
			body: string;
			status: string;
			error: string | null;
			callDate: string | null;
			createdAt: Date;
		}[]
	>`select n.id, p.name as person_name, n.channel, n.recipient, n.subject, n.body, n.status, n.error,
			n.call_date, n.created_at
		from notifications n left join people p on p.id = n.person_id
		where n.production_id = ${productionId} order by n.created_at desc limit ${limit}`;
}
