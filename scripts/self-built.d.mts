export function countSelfBuilt(repo: string, token: string | undefined, fetchFn?: typeof fetch): Promise<{ zero: number; total: number }>;
export function badge(counts: { zero: number; total: number }): { schemaVersion: 1; label: string; message: string; color: string };
