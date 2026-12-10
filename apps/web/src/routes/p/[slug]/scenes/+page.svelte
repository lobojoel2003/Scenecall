<script lang="ts">
	import { enhance } from '$app/forms';
	import { SvelteSet } from 'svelte/reactivity';
	import { formatWorkCell, parseBreakdown } from '#lib/breakdown.ts';
	import { sceneName } from '#lib/problem.ts';
	import { fmtDuration } from '#lib/time.ts';
	import { KIND_LABEL, SCENE_KINDS } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let text = $state('');
	const preview = $derived(parseBreakdown(text));

	const key = (s: string, c: string) => `${s}|${c}`;
	const cells = new SvelteSet<string>();
	let dirty = $state(false);
	$effect.pre(() => {
		cells.clear();
		for (const sc of data.sceneCharacters) cells.add(key(sc.sceneId, sc.characterId));
		dirty = false;
	});
	function toggle(s: string, c: string) {
		const k = key(s, c);
		if (cells.has(k)) cells.delete(k);
		else cells.add(k);
		dirty = true;
	}
	const actorName = $derived(new Map(data.people.map((p) => [p.id, p.name])));
	const sceneCount = (s: string) => data.characters.filter((c) => cells.has(key(s, c.id))).length;
	const charCount = (c: string) => data.scenes.filter((s) => cells.has(key(s.id, c))).length;

	const workFor = (sceneId: string, kind: string) =>
		data.workItems.find((w) => w.sceneId === sceneId && w.kind === kind);
	const runs = $derived(data.workItems.filter((w) => w.kind === 'run'));
	const totalMinutes = $derived(data.workItems.reduce((s, w) => s + w.minutes * w.sessions, 0));
	const message = $derived(
		form && 'saved' in form ? form.saved : form && 'imported' in form ? form.imported : null
	);
</script>

<div class="page-head">
	<div>
		<h2>Scene breakdown</h2>
		<p>
			Paste your breakdown or tick who is in each scene. Scenecall calls an actor only for the
			scenes their characters are in.
		</p>
	</div>
</div>

{#if message}<div class="alert alert-ok"><p>{message}</p></div>{/if}

<details class="card paste" open={data.scenes.length === 0}>
	<summary>
		<h3>Paste a breakdown</h3>
		<span class="muted">from a script, document or spreadsheet</span>
	</summary>
	<form
		method="post"
		action="?/import"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<div class="paste-grid">
			<div>
				<label for="breakdown">One scene per line, or a grid copied from a spreadsheet</label>
				<textarea
					id="breakdown"
					name="breakdown"
					bind:value={text}
					placeholder="1.1 The Court: Theseus, Hippolyta, Egeus, Hermia&#10;1.2 Quince's house: Quince, Bottom, Flute, Snout&#10;Act 2, Scene 1 – The wood: Puck, Oberon, Titania"
				></textarea>
			</div>
			<div class="preview">
				<h3>Preview</h3>
				{#if preview.format === 'empty'}
					<p class="muted">Paste to see what Scenecall reads.</p>
				{:else}
					<p>
						<strong>{preview.scenes.length}</strong> scenes ·
						<strong>{preview.characters.length}</strong> characters
						<span class="badge">{preview.format === 'grid' ? 'grid' : 'lines'}</span>
					</p>
					<ul class="mini">
						{#each preview.scenes.slice(0, 8) as s (`${s.act}.${s.number}`)}
							<li>
								<b>{s.act}.{s.number}</b>
								{s.title ?? ''} <span class="muted">· {s.characters.length}</span>
							</li>
						{/each}
					</ul>
					{#each preview.errors as e (e.line)}
						<p class="err">Line {e.line}: {e.message}</p>
					{/each}
				{/if}
			</div>
		</div>
		{#if form && 'importError' in form}<div class="alert alert-bad">
				<p>{form.importError}</p>
			</div>{/if}
		<div class="row">
			<button class="btn-primary" disabled={!preview.scenes.length}>Import scenes</button>
			<label class="check">
				<input type="radio" name="mode" value="merge" checked /> Add to existing
			</label>
			<label class="check">
				<input type="radio" name="mode" value="replace" /> Replace everything
			</label>
		</div>
	</form>
</details>

{#if data.scenes.length}
	<form
		method="post"
		action="?/grid"
		class="card"
		use:enhance={() =>
			async ({ update }) => {
				await update({ reset: false });
				dirty = false;
			}}
	>
		<div class="card-head">
			<h3>Who is in each scene</h3>
			<div class="row">
				{#if dirty}<span class="badge badge-warn">Unsaved changes</span>{/if}
				<button class="btn-primary btn-small" disabled={!dirty}>Save breakdown</button>
			</div>
		</div>
		<div class="table-wrap grid-wrap">
			<table class="tick">
				<thead>
					<tr>
						<th class="corner">Scene</th>
						{#each data.characters as c (c.id)}
							<th
								class="char"
								title={c.personId ? `Played by ${actorName.get(c.personId)}` : 'No actor yet'}
							>
								<span class:unassigned={!c.personId}>{c.name}</span>
							</th>
						{/each}
						<th class="n">#</th>
					</tr>
				</thead>
				<tbody>
					{#each data.scenes as s (s.id)}
						<tr>
							<th class="scene" scope="row">
								<span class="num">{s.act}.{s.number}</span>
								<span class="title">{s.title ?? sceneName(s)}</span>
							</th>
							{#each data.characters as c (c.id)}
								<td class="cell">
									<input
										type="checkbox"
										name="cell"
										value={key(s.id, c.id)}
										checked={cells.has(key(s.id, c.id))}
										onchange={() => toggle(s.id, c.id)}
										aria-label="{c.name} in {sceneName(s)}"
									/>
								</td>
							{/each}
							<td class="n">{sceneCount(s.id)}</td>
						</tr>
					{/each}
					<tr class="totals">
						<th scope="row">Scenes</th>
						{#each data.characters as c (c.id)}<td class="n">{charCount(c.id)}</td>{/each}
						<td></td>
					</tr>
				</tbody>
			</table>
		</div>
	</form>

	<form
		method="post"
		action="?/work"
		class="card"
		use:enhance={() =>
			async ({ update }) =>
				update({ reset: false })}
	>
		<div class="card-head">
			<div>
				<h3>Work plan</h3>
				<p class="muted" style="margin:0">
					Minutes per session; <code>45×2</code> means two 45-minute sessions. Leave blank for none.
					Total {fmtDuration(totalMinutes)}.
				</p>
			</div>
			<button class="btn-primary btn-small">Save work plan</button>
		</div>
		{#if form && 'workError' in form}<div class="alert alert-bad"><p>{form.workError}</p></div>{/if}
		<div class="table-wrap">
			<table>
				<thead>
					<tr>
						<th>Scene</th>
						{#each SCENE_KINDS as k (k)}<th>
								<span class="kind kind-{k}"></span>
								{KIND_LABEL[k]}
							</th>{/each}
						<th></th>
					</tr>
				</thead>
				<tbody>
					{#each data.scenes as s (s.id)}
						<tr>
							<td><b>{s.act}.{s.number}</b> <span class="muted">{s.title ?? ''}</span></td>
							{#each SCENE_KINDS as k (k)}
								<td class="work">
									<input
										name="w|{s.id}|{k}"
										value={formatWorkCell(workFor(s.id, k))}
										inputmode="numeric"
										placeholder="–"
										aria-label="{KIND_LABEL[k]} minutes for {sceneName(s)}"
									/>
								</td>
							{/each}
							<td class="actions">
								<button
									class="btn-quiet btn-small"
									formaction="?/deleteScene"
									name="id"
									value={s.id}
									onclick={(e) => {
										if (!confirm(`Delete ${sceneName(s)}?`)) e.preventDefault();
									}}
								>
									Delete
								</button>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</form>
{/if}

<div class="grid grid-2" style="margin-top:16px">
	<section class="card">
		<h3>Run-throughs</h3>
		<p class="muted">
			Runs call everyone in their scope. Rules decide when they happen (Saturdays, after blocking).
		</p>
		{#if runs.length}
			<ul class="runs">
				{#each runs as r (r.id)}
					<li>
						<span class="kind kind-run"></span>
						<span>
							<b>{r.label ?? (r.act ? `Act ${r.act} run-through` : 'Full run-through')}</b>
							<span class="muted">· {fmtDuration(r.minutes)} × {r.sessions}</span>
						</span>
						<form method="post" action="?/deleteItem" use:enhance>
							<button class="btn-quiet btn-small" name="id" value={r.id}>Remove</button>
						</form>
					</li>
				{/each}
			</ul>
		{/if}
		<form method="post" action="?/addRun" use:enhance>
			<div class="fields">
				<div>
					<label for="run-label">Name</label><input
						id="run-label"
						name="label"
						placeholder="Full run-through"
					/>
				</div>
				<div>
					<label for="run-act">Act (blank = whole show)</label><input
						id="run-act"
						name="act"
						type="number"
						min="1"
					/>
				</div>
				<div>
					<label for="run-min">Minutes</label><input
						id="run-min"
						name="minutes"
						type="number"
						value="180"
						min="15"
					/>
				</div>
				<div>
					<label for="run-n">How many</label><input
						id="run-n"
						name="sessions"
						type="number"
						value="2"
						min="1"
						max="20"
					/>
				</div>
			</div>
			{#if form && 'runError' in form}<p class="err">{form.runError}</p>{/if}
			<button style="margin-top:12px">Add run-through</button>
		</form>
	</section>
	<section class="card">
		<h3>Add a scene or character</h3>
		{#if form && 'sceneError' in form}<div class="alert alert-bad">
				<p>{form.sceneError}</p>
			</div>{/if}
		<form method="post" action="?/addScene" use:enhance>
			<div class="fields">
				<div>
					<label for="s-act">Act</label><input
						id="s-act"
						name="act"
						type="number"
						min="1"
						value="1"
					/>
				</div>
				<div>
					<label for="s-num">Scene</label><input
						id="s-num"
						name="number"
						type="number"
						min="1"
						value={data.scenes.length + 1}
					/>
				</div>
				<div><label for="s-title">Title</label><input id="s-title" name="title" /></div>
			</div>
			<button style="margin-top:12px">Add scene</button>
		</form>
		<form method="post" action="?/addCharacter" use:enhance style="margin-top:16px">
			<label for="c-name">Character</label>
			<div class="row" style="flex-wrap:nowrap">
				<input id="c-name" name="name" placeholder="Fairy Chorus 5" />
				<button>Add</button>
			</div>
		</form>
	</section>
</div>

<style>
	.paste summary {
		display: flex;
		align-items: baseline;
		gap: 10px;
		cursor: pointer;
		list-style: none;
	}
	.paste summary h3 {
		margin: 0;
	}
	.paste[open] summary {
		margin-bottom: 14px;
	}
	.paste-grid {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: 16px;
		margin-bottom: 12px;
	}
	@media (max-width: 760px) {
		.paste-grid {
			grid-template-columns: 1fr;
		}
	}
	.preview {
		background: var(--surface-2);
		border-radius: var(--radius-sm);
		padding: 12px 14px;
		font-size: 13px;
	}
	.mini {
		margin: 0;
		padding-left: 0;
		list-style: none;
	}
	.err {
		color: var(--bad);
		font-size: 13px;
		margin: 6px 0 0;
	}
	.grid-wrap {
		max-height: 70vh;
	}
	table.tick {
		font-size: 13px;
		width: auto;
	}
	.tick th,
	.tick td {
		padding: 4px 6px;
	}
	.tick thead th {
		position: sticky;
		top: 0;
		z-index: 2;
	}
	.tick th.char {
		vertical-align: bottom;
		text-transform: none;
		letter-spacing: 0;
		font-size: 12.5px;
		color: var(--ink-2);
		height: 128px;
		min-width: 30px;
	}
	.tick th.char span {
		writing-mode: vertical-rl;
		transform: rotate(180deg);
		white-space: nowrap;
	}
	.tick th.char span.unassigned {
		color: var(--bad);
	}
	.tick th.scene,
	.tick th.corner,
	.totals th {
		position: sticky;
		left: 0;
		z-index: 1;
		background: var(--surface);
		text-transform: none;
		letter-spacing: 0;
		font-size: 13px;
		color: var(--ink);
		min-width: 210px;
		white-space: nowrap;
	}
	.tick th.corner {
		z-index: 3;
		background: var(--surface-2);
		vertical-align: bottom;
	}
	.scene .num {
		font-weight: 700;
		margin-right: 6px;
	}
	.scene .title {
		color: var(--muted);
		font-weight: 450;
	}
	.cell {
		text-align: center;
	}
	.cell input {
		width: 17px;
		height: 17px;
		accent-color: var(--accent);
		cursor: pointer;
	}
	.tick tbody tr:hover td,
	.tick tbody tr:hover th {
		background: var(--accent-soft);
	}
	.n {
		text-align: center;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.totals td,
	.totals th {
		background: var(--surface-2);
		font-weight: 600;
	}
	td.work input {
		width: 90px;
		text-align: center;
	}
	.actions {
		text-align: right;
	}
	.runs {
		list-style: none;
		padding: 0;
		margin: 0 0 16px;
		display: grid;
		gap: 6px;
	}
	.runs li {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.runs li > span:nth-child(2) {
		flex: 1;
	}
</style>
