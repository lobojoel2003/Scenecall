<script lang="ts">
	import { enhance } from '$app/forms';
	import { fmtDate } from '#lib/time.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let busy = $state(false);
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
</script>

<svelte:head><title>Productions · Scenecall</title></svelte:head>

<div class="container">
	<section class="hero">
		<div>
			<h1>Rehearsal schedules that keep the whole cast in the room.</h1>
			<p>
				Tick who is in each scene, let actors enter conflicts from their phones, and Scenecall
				proposes a calendar that rehearses the most scenes with everyone present, follows the
				director's rules, and explains every trade-off.
			</p>
		</div>
		<form
			method="post"
			action="?/demo"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update();
					busy = false;
				};
			}}
		>
			<button class="btn-gold" disabled={busy}>
				{busy ? 'Setting the stage…' : 'Try the demo production'}
			</button>
		</form>
	</section>

	<div class="layout">
		<section>
			<div class="spread" style="margin-bottom: 12px">
				<h2>Productions</h2>
				<span class="muted">{data.productions.length} total</span>
			</div>
			{#if data.productions.length === 0}
				<div class="card empty">
					<h3>No productions yet</h3>
					<p>Create one on the right, or open the demo to see a full show solved.</p>
				</div>
			{:else}
				<div class="list">
					{#each data.productions as p (p.id)}
						<a class="card production" href="/p/{p.slug}">
							<div class="spread">
								<h3>{p.name}</h3>
								{#if p.needsRepair}
									<span class="badge badge-warn">Needs repair</span>
								{:else if p.coverage !== null}
									<span class="badge badge-ok">
										Published · {Math.round(p.coverage * 100)}% full cast
									</span>
								{:else}
									<span class="badge">Not scheduled</span>
								{/if}
							</div>
							<p class="muted">
								{p.venue ?? 'No venue'}
								{#if p.firstDay && p.lastDay}· {fmtDate(p.firstDay)} – {fmtDate(p.lastDay)}{/if}
								{#if p.opening}· opens {fmtDate(p.opening)}{/if}
							</p>
							<div class="row facts">
								<span><b>{p.people}</b> people</span>
								<span><b>{p.scenes}</b> scenes</span>
								<span><b>{p.days}</b> rehearsal days</span>
								<span><b>{p.submitted}/{p.people}</b> conflicts in</span>
							</div>
						</a>
					{/each}
				</div>
			{/if}
		</section>

		<aside class="card">
			<h2>New production</h2>
			{#if form?.error}<div class="alert alert-bad"><p>{form.error}</p></div>{/if}
			<form method="post" action="?/create">
				<div class="field">
					<label for="name">Name</label>
					<input
						id="name"
						name="name"
						placeholder="Into the Woods"
						value={form?.name ?? ''}
						required
					/>
				</div>
				<div class="field">
					<label for="venue">Rehearsal venue</label>
					<input id="venue" name="venue" placeholder="Community Hall, Room B" />
				</div>
				<div class="fields">
					<div class="field">
						<label for="opening">Opening night</label>
						<input id="opening" name="opening" type="date" />
					</div>
					<div class="field">
						<label for="timezone">Time zone</label>
						<input id="timezone" name="timezone" value={zone} />
					</div>
				</div>
				<button class="btn-primary">Create production</button>
			</form>
		</aside>
	</div>
</div>

<style>
	.hero {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 24px;
		flex-wrap: wrap;
		padding: 28px 32px;
		margin-bottom: 28px;
		border-radius: 18px;
		color: #fff7ea;
		background:
			radial-gradient(ellipse at 50% -40%, rgb(255 230 180 / 35%), transparent 60%),
			linear-gradient(135deg, #7a1426, #9b1c31 55%, #6f1222);
		box-shadow: var(--shadow-lg);
	}
	.hero h1 {
		color: #fff;
		max-width: 22ch;
		font-size: 2.1rem;
	}
	.hero p {
		max-width: 60ch;
		opacity: 0.9;
		margin: 0;
	}
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 360px;
		gap: 24px;
		align-items: start;
	}
	@media (max-width: 900px) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
	.list {
		display: grid;
		gap: 12px;
	}
	.production {
		display: block;
		color: inherit;
		text-decoration: none;
		transition:
			box-shadow 0.15s,
			transform 0.15s;
	}
	.production:hover {
		box-shadow: var(--shadow-lg);
		transform: translateY(-1px);
	}
	.production h3 {
		margin: 0;
		font-size: 1.2rem;
	}
	.production p {
		margin: 4px 0 10px;
	}
	.facts {
		gap: 18px;
		font-size: 13px;
		color: var(--muted);
	}
	.facts b {
		color: var(--ink);
	}
</style>
