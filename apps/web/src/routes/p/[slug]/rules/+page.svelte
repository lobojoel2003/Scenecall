<script lang="ts">
	import { enhance } from '$app/forms';
	import { TEMPLATES, WEEKDAY_NAMES } from '#lib/rules.ts';
	import { KIND_LABEL, KINDS, type RuleTemplate } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let template = $state<RuleTemplate>('act_order');
	const help = $derived(TEMPLATES.find((t) => t.id === template)?.help ?? '');
</script>

<div class="page-head">
	<div>
		<h2>Director's rules</h2>
		<p>
			Hard rules are never broken; if one makes a scene impossible, Scenecall says so. Soft rules
			bend only when that keeps more scenes with their full cast, and every bend is explained.
		</p>
	</div>
</div>

{#if form && 'saved' in form}<div class="alert alert-ok"><p>{form.saved}</p></div>{/if}
{#if form && 'error' in form}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}

<div class="layout">
	<section class="rules">
		{#each data.rules as r (r.id)}
			<article class="card rule" class:off={!r.enabled}>
				<div class="spread">
					<div>
						<h3>{r.text}</h3>
						{#if r.expanded.length > 1}
							<p class="muted small">{r.expanded.join(' · ')}</p>
						{/if}
					</div>
					<div class="row">
						<form method="post" action="?/toggle" use:enhance>
							<input type="hidden" name="id" value={r.id} />
							<input type="hidden" name="field" value="hard" />
							<input type="hidden" name="value" value={String(!r.hard)} />
							<button class="pill" class:hard={r.hard} title="Switch between hard and soft">
								{r.hard ? 'Hard' : 'Soft'}
							</button>
						</form>
						<form method="post" action="?/toggle" use:enhance>
							<input type="hidden" name="id" value={r.id} />
							<input type="hidden" name="field" value="enabled" />
							<input type="hidden" name="value" value={String(!r.enabled)} />
							<button
								class="switch"
								class:on={r.enabled}
								role="switch"
								aria-checked={r.enabled}
								aria-label="Rule enabled"
							>
								<span></span>
							</button>
						</form>
						<form method="post" action="?/delete" use:enhance>
							<button class="btn-quiet btn-small" name="id" value={r.id} aria-label="Delete rule">
								✕
							</button>
						</form>
					</div>
				</div>
			</article>
		{:else}
			<div class="card empty">
				<h3>No rules</h3>
				<p>Scenecall will still maximise full-cast rehearsals.</p>
			</div>
		{/each}
	</section>

	<aside>
		<form method="post" action="?/add" class="card" use:enhance>
			<h3>Add a rule</h3>
			<div class="field">
				<label for="template">Type</label>
				<select id="template" name="template" bind:value={template}>
					{#each TEMPLATES as t (t.id)}<option value={t.id}>{t.title}</option>{/each}
				</select>
				<p class="muted small" style="margin-top:6px">{help}</p>
			</div>

			{#if template === 'act_order' || template === 'weekdays' || template === 'window'}
				<div class="field">
					<label for="kind">Work</label>
					<select
						id="kind"
						name="kind"
						value={template === 'act_order'
							? 'blocking'
							: template === 'weekdays'
								? 'run'
								: 'choreography'}
					>
						{#each KINDS as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
					</select>
				</div>
			{/if}
			{#if template === 'kind_order'}
				<div class="fields">
					<div>
						<label for="before">First</label>
						<select id="before" name="before" value="music">
							{#each KINDS as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
						</select>
					</div>
					<div>
						<label for="after">Then</label>
						<select id="after" name="after" value="choreography">
							{#each KINDS as k (k)}<option value={k}>{KIND_LABEL[k]}</option>{/each}
						</select>
					</div>
				</div>
				<label class="check field">
					<input type="checkbox" name="perScene" checked /> Within each scene (otherwise across the whole
					show)
				</label>
			{/if}
			{#if template === 'weekdays'}
				<div class="field row">
					{#each WEEKDAY_NAMES as name, i (name)}
						<label class="check">
							<input type="checkbox" name="weekdays" value={i} checked={i === 5} />
							{name.slice(0, 3)}
						</label>
					{/each}
				</div>
			{/if}
			{#if template === 'window'}
				<div class="fields field">
					<div>
						<label for="nb">Not before</label><input id="nb" type="date" name="notBefore" />
					</div>
					<div><label for="na">Not after</label><input id="na" type="date" name="notAfter" /></div>
				</div>
			{/if}
			{#if template === 'daily_cap'}
				<div class="field">
					<label for="hours">Hours per person per day</label>
					<input id="hours" name="hours" type="number" step="0.5" min="0.5" max="12" value="3" />
				</div>
			{/if}
			<div class="field row">
				<label class="check">
					<input type="radio" name="strength" value="hard" checked /> Hard
				</label>
				<label class="check">
					<input type="radio" name="strength" value="soft" /> Soft (may bend)
				</label>
			</div>
			<button class="btn-primary">Add rule</button>
		</form>
	</aside>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: 20px;
		align-items: start;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.rules {
		display: grid;
		gap: 10px;
	}
	.rule {
		margin: 0 !important;
		padding: 14px 18px;
	}
	.rule h3 {
		margin: 0;
		font-size: 1.02rem;
	}
	.rule.off h3 {
		color: var(--muted);
		text-decoration: line-through;
	}
	.small {
		font-size: 12.5px;
		margin: 2px 0 0;
	}
	.pill {
		padding: 5px 12px;
		font-size: 12px;
		background: var(--info-soft);
		color: var(--info);
		border-color: transparent;
	}
	.pill.hard {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.switch {
		width: 42px;
		height: 24px;
		padding: 0;
		border-radius: 99px;
		background: var(--line-strong);
		border: 0;
		position: relative;
		justify-content: flex-start;
	}
	.switch span {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 18px;
		height: 18px;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 2px rgb(0 0 0 / 20%);
		transition: left 0.15s;
	}
	.switch.on {
		background: var(--ok);
	}
	.switch.on span {
		left: 21px;
	}
</style>
