<script lang="ts">
	import '../app.css';
	import logo from '#lib/assets/logo.svg';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
	const actorView = $derived(page.url.pathname.startsWith('/c/'));
</script>

<svelte:head>
	<link rel="icon" href={logo} />
	<meta name="theme-color" content="#9b1c31" />
</svelte:head>

{#if !actorView}
	<header class="topbar">
		<div class="container spread">
			<a class="brand" href="/">
				<img src={logo} alt="" width="30" height="30" />
				<span>Scenecall</span>
			</a>
			<nav class="row">
				<a href="/" class="btn btn-quiet">Productions</a>
				<a href="https://github.com/lobojoel2003/Scenecall#readme" class="btn btn-quiet">Docs</a>
				{#if data.authRequired && data.authed}
					<form method="post" action="/logout"><button class="btn-quiet">Sign out</button></form>
				{/if}
			</nav>
		</div>
	</header>
{/if}

<main class:actor={actorView}>
	{@render children()}
</main>

{#if !actorView}
	<footer class="container">
		<span>Scenecall <span class="mono" title="version+build">{data.build.full}</span></span>
		<span>
			<a href="https://github.com/lobojoel2003/Scenecall">Source (AGPL-3.0)</a> ·
			<a href="/api/version">API version</a>
		</span>
	</footer>
{/if}

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: 20;
		background: rgb(246 242 235 / 88%);
		backdrop-filter: saturate(1.4) blur(10px);
		border-bottom: 1px solid var(--line);
		padding: 10px 0;
	}
	.brand {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		font-family: var(--serif);
		font-weight: 650;
		font-size: 1.25rem;
		color: var(--ink);
		text-decoration: none;
	}
	main {
		min-height: calc(100vh - 140px);
		padding: 24px 0 48px;
	}
	main.actor {
		padding: 0;
	}
	footer {
		display: flex;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px;
		padding-top: 18px;
		padding-bottom: 28px;
		font-size: 13px;
		color: var(--muted);
		border-top: 1px solid var(--line);
	}
	footer a {
		color: var(--muted);
	}
</style>
