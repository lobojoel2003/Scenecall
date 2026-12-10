<script lang="ts">
	import { enhance } from '$app/forms';
	import CopyButton from '#lib/components/CopyButton.svelte';
	import { KIND_LABEL, KINDS } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let editing = $state<string | null>(null);
	let filter = $state('');
	const actors = $derived(data.people.filter((p) => p.role === 'actor'));
	const shown = $derived(
		data.people.filter(
			(p) =>
				!filter ||
				p.name.toLowerCase().includes(filter.toLowerCase()) ||
				p.characters.some((c) => c.toLowerCase().includes(filter.toLowerCase()))
		)
	);
	const submitted = $derived(actors.filter((a) => a.conflictsSubmittedAt).length);
	const fmtWhen = (d: Date | null) =>
		d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null;
</script>

<div class="page-head">
	<div>
		<h2>Cast &amp; crew</h2>
		<p>
			Each person has a private link for entering conflicts on their phone and a calendar feed of
			their calls.
			{submitted} of {actors.length} actors have sent conflicts.
		</p>
	</div>
	<input
		class="search"
		placeholder="Search names or characters"
		bind:value={filter}
		aria-label="Search cast"
	/>
</div>

{#if form && 'saved' in form}<div class="alert alert-ok"><p>{form.saved}</p></div>{/if}
{#if form && 'error' in form}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}

<div class="table-wrap">
	<table>
		<thead>
			<tr>
				<th>Name</th>
				<th>Plays / works on</th>
				<th>Contact</th>
				<th>Conflicts</th>
				<th>Personal link</th>
				<th></th>
			</tr>
		</thead>
		<tbody>
			{#each shown as p (p.id)}
				<tr>
					<td>
						<b>{p.name}</b>
						{#if p.role === 'staff'}<span class="badge badge-info">Staff</span>{/if}
					</td>
					<td class="muted">
						{#if p.role === 'staff'}
							{p.staffKinds.map((k) => KIND_LABEL[k as keyof typeof KIND_LABEL] ?? k).join(', ') ||
								'—'}
						{:else}
							{p.characters.join(', ') || '—'}
						{/if}
					</td>
					<td class="contact">
						{#if p.email}<div>{p.email}</div>{/if}
						{#if p.phone}<div class="muted">{p.phone}</div>{/if}
					</td>
					<td>
						{#if p.conflictsSubmittedAt}
							<span class="badge badge-ok">{p.conflicts} · {fmtWhen(p.conflictsSubmittedAt)}</span>
						{:else}
							<span class="badge badge-warn">Waiting</span>
						{/if}
					</td>
					<td class="row" style="flex-wrap:nowrap">
						<CopyButton text="{data.base}/c/{p.token}" />
						<a class="btn btn-small btn-quiet" href="/c/{p.token}" target="_blank" rel="noreferrer">
							Open
						</a>
					</td>
					<td style="text-align:right">
						<button
							class="btn-small btn-quiet"
							onclick={() => (editing = editing === p.id ? null : p.id)}
						>
							{editing === p.id ? 'Close' : 'Edit'}
						</button>
					</td>
				</tr>
				{#if editing === p.id}
					<tr class="edit">
						<td colspan="6">
							<form
								method="post"
								action="?/update"
								use:enhance={() =>
									async ({ update, result }) => {
										await update({ reset: false });
										if (result.type === 'success') editing = null;
									}}
							>
								<input type="hidden" name="id" value={p.id} />
								{@render personFields(p)}
								<div class="row">
									<button class="btn-primary btn-small">Save</button>
									<button
										class="btn-small"
										formaction="?/rotate"
										title="Use this if a personal link was shared by mistake"
										onclick={(e) => {
											if (
												!confirm(
													`Make a new private link for ${p.name}? The old link and calendar feed stop working.`
												)
											)
												e.preventDefault();
										}}
									>
										New private link
									</button>
									<button
										class="btn-small btn-danger"
										formaction="?/delete"
										onclick={(e) => {
											if (!confirm(`Remove ${p.name} and their conflicts?`)) e.preventDefault();
										}}
									>
										Remove
									</button>
								</div>
							</form>
						</td>
					</tr>
				{/if}
			{/each}
		</tbody>
	</table>
</div>

{#snippet personFields(p?: (typeof data.people)[number])}
	<div class="fields">
		<div>
			<label for="n-{p?.id ?? 'new'}">Name</label><input
				id="n-{p?.id ?? 'new'}"
				name="name"
				value={p?.name ?? ''}
				required
			/>
		</div>
		<div>
			<label for="e-{p?.id ?? 'new'}">Email</label><input
				id="e-{p?.id ?? 'new'}"
				name="email"
				type="email"
				value={p?.email ?? ''}
			/>
		</div>
		<div>
			<label for="ph-{p?.id ?? 'new'}">Mobile</label><input
				id="ph-{p?.id ?? 'new'}"
				name="phone"
				type="tel"
				value={p?.phone ?? ''}
			/>
		</div>
		<div>
			<label for="r-{p?.id ?? 'new'}">Role</label>
			<select id="r-{p?.id ?? 'new'}" name="role" value={p?.role ?? 'actor'}>
				<option value="actor">Actor</option>
				<option value="staff">Staff (director, music director…)</option>
			</select>
		</div>
	</div>
	<div class="fields" style="margin-top:12px">
		<div>
			<label for="ch-{p?.id ?? 'new'}">Characters (comma separated)</label>
			<input
				id="ch-{p?.id ?? 'new'}"
				name="characters"
				value={p?.characters.join(', ') ?? ''}
				placeholder="Puck, First Fairy"
			/>
		</div>
		<div>
			<span class="label">Staff: needed for</span>
			<div class="row">
				{#each KINDS as k (k)}
					<label class="check">
						<input
							type="checkbox"
							name="staffKinds"
							value={k}
							checked={p?.staffKinds.includes(k)}
						/>
						{KIND_LABEL[k]}
					</label>
				{/each}
			</div>
		</div>
		<div>
			<span class="label">Send calls by</span>
			<div class="row">
				<label class="check">
					<input type="checkbox" name="notifyEmail" checked={p?.notifyEmail ?? true} /> Email
				</label>
				<label class="check">
					<input type="checkbox" name="notifySms" checked={p?.notifySms ?? false} /> SMS
				</label>
			</div>
		</div>
	</div>
{/snippet}

<div class="grid grid-2" style="margin-top:16px">
	<section class="card">
		<h3>Add a person</h3>
		<form method="post" action="?/add" use:enhance>
			{@render personFields()}
			<button class="btn-primary" style="margin-top:12px">Add person</button>
		</form>
	</section>
	<section class="card">
		<h3>Paste a cast list</h3>
		<p class="muted">
			One person per line: name, email, mobile, characters. Spreadsheet columns work too.
		</p>
		<form method="post" action="?/bulk" use:enhance>
			<textarea
				name="list"
				placeholder="Maya Chen, maya@example.com, +1 555 0100, Hermia&#10;Jamal Rivers, jamal@example.com, , Lysander"
			></textarea>
			<button style="margin-top:12px">Add everyone</button>
		</form>
	</section>
</div>

{#if data.characters.length}
	<form
		method="post"
		action="?/assign"
		class="card"
		style="margin-top:16px"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<div class="card-head">
			<h3>Casting</h3>
			<button class="btn-primary btn-small">Save casting</button>
		</div>
		<div class="casting">
			{#each data.characters as c (c.id)}
				<label class="cast-row">
					<span class:unassigned={!c.personId}>{c.name}</span>
					<select name="char:{c.id}" value={c.personId ?? ''}>
						<option value="">— not cast —</option>
						{#each actors as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
					</select>
				</label>
			{/each}
		</div>
	</form>
{/if}

<style>
	.search {
		max-width: 280px;
	}
	.contact {
		font-size: 13px;
	}
	tr.edit td {
		background: var(--surface-2);
		padding: 16px;
	}
	.label {
		display: block;
		font-size: 13px;
		font-weight: 550;
		color: var(--ink-2);
		margin-bottom: 6px;
	}
	.casting {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
		gap: 8px 20px;
	}
	.cast-row {
		display: grid;
		grid-template-columns: 120px 1fr;
		align-items: center;
		gap: 10px;
		font-weight: 500;
		margin: 0;
	}
	.unassigned {
		color: var(--bad);
	}
</style>
