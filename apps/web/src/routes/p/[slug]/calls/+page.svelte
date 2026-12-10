<script lang="ts">
	import { enhance } from '$app/forms';
	import { fmtDate, fmtRange, fmtTime, fmtDuration } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const called = $derived(data.rows.filter((r) => r.call));
	const affected = $derived(data.rows.filter((r) => r.changed));
	const status = (r: (typeof data.rows)[number]) =>
		!r.call
			? { text: 'No longer called', cls: 'badge-bad' }
			: r.lastSent === null
				? { text: 'Not sent yet', cls: 'badge-warn' }
				: r.changed
					? { text: 'Changed since sent', cls: 'badge-accent' }
					: { text: 'Up to date', cls: 'badge-ok' };
	const when = (d: Date) =>
		new Date(d).toLocaleString('en-GB', {
			day: 'numeric',
			month: 'short',
			hour: '2-digit',
			minute: '2-digit'
		});
</script>

<div class="page-head">
	<div>
		<h2>Calls for {fmtDate(data.date, { long: true })}</h2>
		<p>
			Only people whose call differs from what they were last sent hear from Scenecall, so a repair
			never spams the whole cast.
		</p>
	</div>
	<form method="get" class="row">
		<input
			type="date"
			name="date"
			value={data.date}
			aria-label="Date"
			onchange={(e) => e.currentTarget.form?.requestSubmit()}
		/>
	</form>
</div>

<nav class="chips" aria-label="Upcoming rehearsals">
	{#each data.upcoming as d (d)}
		<a href="?date={d}" class="chip" class:on={d === data.date}>
			{d === data.tomorrow ? 'Tomorrow' : d === data.today ? 'Today' : fmtDate(d)}
		</a>
	{/each}
</nav>

{#if form && 'sent' in form}
	<div class="alert {form.failed?.length ? 'alert-warn' : 'alert-ok'}">
		<div>
			<p>
				{form.people
					? `Sent ${form.people === 1 ? 'a call' : 'calls'} to ${form.people} ${form.people === 1 ? 'person' : 'people'}.`
					: 'Nobody needed a new message.'}
				{#if form.outbox}{form.outbox} went to the outbox because email/SMS is not set up for them.{/if}
			</p>
			{#each form.failed ?? [] as f (f)}<p class="small">✕ {f}</p>{/each}
		</div>
	</div>
{/if}
{#if form && 'error' in form}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}

<div class="layout">
	<section>
		<div class="card bar spread">
			<div class="row">
				<span><b>{called.length}</b> called</span>
				<span><b>{affected.length}</b> need a message</span>
				<span class="muted small">
					Email {data.channels.email ? 'on' : 'off'} · SMS {data.channels.sms ? 'on' : 'off'}
				</span>
			</div>
			<div class="row">
				<form method="post" action="?/send" use:enhance>
					<input type="hidden" name="date" value={data.date} />
					<input type="hidden" name="mode" value="affected" />
					<button class="btn-primary" disabled={!affected.length}>
						Send to {affected.length} affected
					</button>
				</form>
				<form method="post" action="?/send" use:enhance>
					<input type="hidden" name="date" value={data.date} />
					<input type="hidden" name="mode" value="all" />
					<button disabled={!called.length}>Send to everyone called</button>
				</form>
			</div>
		</div>

		{#if data.rows.length === 0}
			<div class="card empty" style="margin-top:12px">
				<h3>Nobody is called</h3>
				<p>Publish a schedule, or pick another rehearsal day.</p>
			</div>
		{:else}
			<div class="table-wrap" style="margin-top:12px">
				<table>
					<thead><tr><th>Person</th><th>Call</th><th>Scenes</th><th>Status</th></tr></thead>
					<tbody>
						{#each data.rows as r (r.personId)}
							{@const st = status(r)}
							<tr class:changed={r.changed}>
								<td>
									<b>{r.name}</b>{#if r.role === 'staff'}
										<span class="badge badge-info">staff</span>{/if}
									<div class="muted small">{r.email ?? r.phone ?? 'no contact details'}</div>
								</td>
								<td class="mono">{r.call ? fmtRange(r.call.call, r.call.release) : '—'}</td>
								<td class="small">
									{#if r.call}
										{#each r.call.items as i (i.taskId)}
											<div>
												<span class="kind kind-{i.kind}"></span>
												{fmtTime(i.start)}
												{i.label}
											</div>
										{/each}
										{#if r.call.idle}<div class="muted">waits {fmtDuration(r.call.idle)}</div>{/if}
									{/if}
								</td>
								<td>
									<span class="badge {st.cls}">{st.text}</span>
									{#if r.sentAt}<div class="muted small">sent {when(r.sentAt)}</div>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>

	<aside class="card">
		<h3>Outbox &amp; log</h3>
		{#if !data.channels.email && !data.channels.sms}
			<p class="muted small">
				Email and SMS are not configured, so messages are kept here. Set <code>SMTP_URL</code> or
				<code>TWILIO_*</code> to deliver them.
			</p>
		{/if}
		{#if data.notifications.length === 0}
			<p class="muted">No messages yet.</p>
		{/if}
		<ul class="log">
			{#each data.notifications as n (n.id)}
				<li>
					<details>
						<summary>
							<span
								class="badge {n.status === 'failed'
									? 'badge-bad'
									: n.status === 'sent'
										? 'badge-ok'
										: ''}"
							>
								{n.channel}
							</span>
							<span><b>{n.personName ?? '?'}</b> · {n.subject ?? n.body.slice(0, 40)}</span>
						</summary>
						<pre>{n.body}</pre>
						{#if n.error}<p class="small" style="color:var(--bad)">{n.error}</p>{/if}
					</details>
				</li>
			{/each}
		</ul>
	</aside>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
		gap: 20px;
		align-items: start;
	}
	@media (max-width: 1000px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.chips {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		margin-bottom: 16px;
	}
	.chip {
		padding: 6px 12px;
		border-radius: 99px;
		background: var(--surface);
		border: 1px solid var(--line);
		color: var(--ink-2);
		text-decoration: none;
		font-size: 13px;
		font-weight: 550;
	}
	.chip.on {
		background: var(--accent);
		border-color: var(--accent);
		color: #fff;
	}
	.bar {
		padding: 12px 16px;
	}
	.bar .row {
		gap: 14px;
	}
	.small {
		font-size: 12.5px;
	}
	tr.changed td {
		background: #fffaf0;
	}
	.log {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: 6px;
		max-height: 70vh;
		overflow: auto;
	}
	.log summary {
		display: flex;
		gap: 8px;
		align-items: baseline;
		cursor: pointer;
		font-size: 13px;
	}
	pre {
		white-space: pre-wrap;
		font-size: 12px;
		background: var(--surface-2);
		padding: 10px;
		border-radius: 8px;
		margin: 6px 0;
	}
</style>
