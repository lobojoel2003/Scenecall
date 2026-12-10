<script lang="ts">
	import { fmtDate, parseDate, weekday } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let view = $state<'people' | 'scenes'>('scenes');
	const dayNum = (d: string) => parseDate(d).getUTCDate();
	const wk = (d: string) => ['M', 'T', 'W', 'T', 'F', 'S', 'S'][weekday(d)];
	const fullCastDays = (cells: { state: string }[]) =>
		cells.filter((c) => c.state === 'free').length;
</script>

<div class="page-head">
	<div>
		<h2>Availability</h2>
		<p>
			Every conflict on every rehearsal day. Scenes show whether their whole cast is free, which is
			the question the solver answers for each slot.
		</p>
	</div>
	<div class="seg" role="tablist">
		<button
			role="tab"
			aria-selected={view === 'scenes'}
			class:on={view === 'scenes'}
			onclick={() => (view = 'scenes')}
		>
			By scene
		</button>
		<button
			role="tab"
			aria-selected={view === 'people'}
			class:on={view === 'people'}
			onclick={() => (view = 'people')}
		>
			By person
		</button>
	</div>
</div>

<div class="legend row">
	<span><i class="c free"></i> Everyone free</span>
	<span><i class="c part"></i> Part of the day</span>
	<span><i class="c out"></i> Someone out all day</span>
</div>

{#if data.days.length === 0}
	<div class="card empty">
		<h3>No rehearsal days yet</h3>
		<p>Add days on the Calendar tab first.</p>
	</div>
{:else}
	<div class="table-wrap heat">
		<table>
			<thead>
				<tr>
					<th class="name">{view === 'scenes' ? 'Scene' : 'Person'}</th>
					{#each data.days as d (d.date)}
						<th class="d" title={fmtDate(d.date, { long: true })} class:sat={weekday(d.date) >= 5}>
							<span>{wk(d.date)}</span><b>{dayNum(d.date)}</b>
						</th>
					{/each}
					<th class="n">{view === 'scenes' ? 'Days' : ''}</th>
				</tr>
			</thead>
			<tbody>
				{#if view === 'scenes'}
					{#each data.scenes as s (s.id)}
						<tr>
							<th class="name" scope="row">
								<b>{s.label}</b>
								{s.title} <span class="muted">· {s.size}</span>
							</th>
							{#each s.cells as c, i (i)}
								<td
									class="c {c.state}"
									title="{fmtDate(data.days[i].date)}{c.text.length
										? `: ${c.text.join(', ')}`
										: ': full cast free'}"
								></td>
							{/each}
							<td class="n">{fullCastDays(s.cells)}</td>
						</tr>
					{/each}
				{:else}
					{#each data.people as p (p.id)}
						<tr>
							<th class="name" scope="row">
								<a href="/c/{p.token}" target="_blank" rel="noreferrer">{p.name}</a>
								{#if !p.submitted}<span class="badge badge-warn">not sent</span>{/if}
								{#if p.role === 'staff'}<span class="badge badge-info">staff</span>{/if}
							</th>
							{#each p.cells as c, i (i)}
								<td
									class="c {c.state}"
									title="{fmtDate(data.days[i].date)}{c.text.length
										? `: ${c.text.join('; ')}`
										: ''}"
								></td>
							{/each}
							<td></td>
						</tr>
					{/each}
					<tr class="foot">
						<th class="name">Actors free all day</th>
						{#each data.freeCount as n, i (i)}<td class="n" class:full={n === data.actors}>
								{n}
							</td>{/each}
						<td></td>
					</tr>
				{/if}
			</tbody>
		</table>
	</div>
	<p class="muted" style="margin-top:10px">
		Hover any cell for details. Click a name to open that person's conflict page.
	</p>
{/if}

<style>
	.seg {
		display: inline-flex;
		background: var(--surface-2);
		border-radius: 999px;
		padding: 3px;
	}
	.seg button {
		border: 0;
		background: transparent;
		padding: 7px 14px;
	}
	.seg button.on {
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.legend {
		gap: 18px;
		font-size: 13px;
		color: var(--muted);
		margin-bottom: 10px;
	}
	.legend i {
		display: inline-block;
		width: 14px;
		height: 14px;
		border-radius: 3px;
		vertical-align: -2px;
		margin-right: 4px;
	}
	.heat table {
		width: auto;
		font-size: 12.5px;
	}
	.heat th,
	.heat td {
		padding: 0;
		border-bottom: 1px solid var(--line);
	}
	.heat th.name {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--surface);
		text-transform: none;
		letter-spacing: 0;
		font-size: 13px;
		color: var(--ink);
		font-weight: 450;
		padding: 6px 12px;
		min-width: 240px;
		white-space: nowrap;
	}
	.heat thead th.name {
		background: var(--surface-2);
		font-weight: 600;
	}
	.heat th.name a {
		color: var(--ink);
		text-decoration: none;
	}
	th.d {
		width: 26px;
		min-width: 26px;
		text-align: center;
		padding: 6px 0;
		line-height: 1.1;
		letter-spacing: 0;
	}
	th.d span {
		display: block;
		font-size: 10px;
		font-weight: 500;
	}
	th.d b {
		font-size: 12px;
		color: var(--ink);
	}
	th.d.sat {
		background: #efe5d4;
	}
	td.c,
	i.c {
		height: 26px;
		border-left: 1px solid rgb(255 255 255 / 70%);
	}
	.legend i.c {
		height: 14px;
		border: 0;
	}
	.c.free {
		background: #d9ecdf;
	}
	.c.part {
		background: #f3d48f;
	}
	.c.out {
		background: #d9574a;
	}
	.n {
		text-align: center;
		color: var(--muted);
		padding: 0 10px !important;
		font-variant-numeric: tabular-nums;
	}
	.foot td.full {
		color: var(--ok);
		font-weight: 700;
	}
</style>
