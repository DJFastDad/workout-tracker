import { useApp } from '../features/store';

export function Toast() {
  const message = useApp((s) => s.toast);
  return (
    <div role="status" aria-live="polite">
      {message && <div className="toast">{message}</div>}
    </div>
  );
}
