import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { TabBar } from './components/TabBar';
import { Train } from './features/Train';
import { Programs } from './features/Programs';
import { Progress } from './features/Progress';
import { SettingsScreen } from './features/Settings';
import { useApp } from './features/store';
import { applyTheme } from './features/theme';
import { settingsRepo } from './data/repo';
import { loadSeed } from './data/seed';
import { requestPersistence } from './data/storage';
import { seedBundle } from './seed';

export function App() {
  const [error, setError] = useState<string | null>(null);
  const ready = useApp((s) => s.settings !== null);

  useEffect(() => {
    (async () => {
      try {
        await loadSeed(seedBundle);
        const settings = await settingsRepo.get();
        applyTheme(settings);
        useApp.getState().setSettings(settings);
        useApp.getState().setStorage(await requestPersistence());
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unknown error');
      }
    })();
  }, []);

  if (error) {
    return (
      <div className="screen" role="alert">
        <h1>Could not open your data</h1>
        <p>{error}</p>
        <p className="muted">
          Your browser may be blocking local storage (for example in private browsing).
        </p>
      </div>
    );
  }
  if (!ready) return null;

  return (
    <HashRouter>
      <div className="app">
        <main>
          <Routes>
            <Route path="/" element={<Train />} />
            <Route path="/programs" element={<Programs />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/settings" element={<SettingsScreen />} />
          </Routes>
        </main>
        <TabBar />
      </div>
    </HashRouter>
  );
}
