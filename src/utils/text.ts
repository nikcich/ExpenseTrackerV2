/** "1 account", "3 accounts" — the count is formatted with thousands separators. */
export const plural = (n: number, one: string, many: string): string => `${n.toLocaleString()} ${n === 1 ? one : many}`;
