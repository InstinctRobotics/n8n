/** Name prefix of the tables a workflow in `folderName` may see: `<folder><separator>`, or undefined when off. */
export function folderTablePrefix(
	folderName: string | null | undefined,
	separator: string,
): string | undefined {
	if (!separator || !folderName) return undefined;
	return `${folderName}${separator}`;
}

/** Keeps the tables whose name starts with `prefix` (case-insensitive), then applies skip/take. */
export function pageByNamePrefix<T extends { name: string }>(
	tables: T[],
	prefix: string,
	skip = 0,
	take?: number,
): { count: number; data: T[] } {
	const wanted = prefix.toLowerCase();
	const matching = tables.filter((t) => t.name.toLowerCase().startsWith(wanted));
	return {
		count: matching.length,
		data: matching.slice(skip, take === undefined ? undefined : skip + take),
	};
}
