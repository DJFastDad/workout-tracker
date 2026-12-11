export const newId = (): string => crypto.randomUUID();
export const nowIso = (): string => new Date().toISOString();

export function stamp<T extends object>(
  fields: T,
): T & { id: string; createdAt: string; updatedAt: string } {
  const t = nowIso();
  return { id: newId(), createdAt: t, updatedAt: t, ...fields };
}
