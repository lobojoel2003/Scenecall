/** Small shared helpers that work on both server and client. */

/** Read a form field as a string; files and missing fields become ''. */
export function field(value: FormDataEntryValue | null | undefined): string {
	return typeof value === 'string' ? value : '';
}

/** Group items by key, keeping first-seen key order. */
export function groupBy<T, K>(items: Iterable<T>, key: (item: T) => K): [K, T[]][] {
	const out = new Map<K, T[]>();
	for (const item of items) {
		const k = key(item);
		const list = out.get(k);
		if (list) list.push(item);
		else out.set(k, [item]);
	}
	return [...out.entries()];
}
