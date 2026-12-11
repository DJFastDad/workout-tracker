import { useApp } from './store';
import { applyTheme } from './theme';
import type { Theme, Unit } from '../data/types';

export function SettingsScreen() {
  const { settings, storage, patchSettings } = useApp();
  if (!settings) return null;

  const setTheme = async (theme: Theme) => {
    await patchSettings({ theme });
    applyTheme({ theme, largeText: settings.largeText });
  };
  const setUnit = (unit: Unit) => patchSettings({ unit });

  return (
    <section className="screen">
      <h1>Settings</h1>
      {storage === 'denied' && (
        <div className="banner" role="alert">
          Your browser did not grant persistent storage. On iPhone, add this app to the Home Screen
          and export a backup often.
        </div>
      )}
      <div className="card">
        <div className="row">
          <span id="unit-label">Units</span>
          <div className="seg" role="group" aria-labelledby="unit-label">
            {(['kg', 'lb'] as const).map((u) => (
              <button key={u} aria-pressed={settings.unit === u} onClick={() => setUnit(u)}>
                {u}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span id="theme-label">Theme</span>
          <div className="seg" role="group" aria-labelledby="theme-label">
            {(['light', 'dark', 'system'] as const).map((t) => (
              <button key={t} aria-pressed={settings.theme === t} onClick={() => setTheme(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="card row">
        <span>Storage</span>
        <span className="muted" data-testid="storage-status">
          {storage === 'persisted'
            ? 'Persistent'
            : storage === 'denied'
              ? 'Not persistent'
              : 'Unsupported'}
        </span>
      </div>
    </section>
  );
}
