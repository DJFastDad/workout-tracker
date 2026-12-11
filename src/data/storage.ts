export type StorageStatus = 'persisted' | 'denied' | 'unsupported';

/** Ask the browser to keep our data. iOS only grants this reliably to a Home Screen install. */
export async function requestPersistence(): Promise<StorageStatus> {
  if (!navigator.storage?.persist) return 'unsupported';
  if (await navigator.storage.persisted()) return 'persisted';
  return (await navigator.storage.persist()) ? 'persisted' : 'denied';
}
