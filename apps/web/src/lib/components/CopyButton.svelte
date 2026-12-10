<script lang="ts">
	let { text, label = 'Copy link' }: { text: string; label?: string } = $props();
	let copied = $state(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(text);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			window.prompt('Copy this link', text);
		}
	}
</script>

<button type="button" class="btn-small" onclick={copy} title={text}>
	{copied ? 'Copied ✓' : label}
</button>
