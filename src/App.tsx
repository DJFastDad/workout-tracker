import { useEffect, useState } from 'react';
import { HashRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { TabBar } from './components/TabBar';
import { Train } from './features/Train';
import { Programs } from './features/Programs';
import { ProgramDetail } from './features/ProgramDetail';
import { Toast } from './components/Toast';
import { WorkoutScreen } from './features/Workout';
import { FirstRun } from './features/FirstRun';
import { Builder } from './features/Builder';
import { Generate } from './features/Generate';
import { Progress } from './features/Progress';
import { ExerciseList } from './features/progress/ExerciseList';
import { ExerciseRecords } from './features/progress/ExerciseRecords';
import { Bodyweight } from './features/progress/Bodyweight';
import { Photos } from './features/progress/Photos';
import { History } from './features/progress/History';
import { Strength } from './features/progress/Strength';
import { Muscles } from './features/progress/Muscles';
import { Trends } from './features/progress/Trends';
import { YearReview } from './features/progress/YearReview';
import { SettingsScreen } from './features/Settings';
import { useApp } from './features/store';
import { applyTheme } from './features/theme';
import { settingsRepo } from './data/repo';
import { ensureSeed } from './data/seed';
import { requestPersistence } from './data/storage';

export function App() {
  const [error, setError] = useState<string | null>(null);
  const ready = useApp((s) => s.settings !== null);

  useEffect(() => {
    (async () => {
      try {
        await ensureSeed();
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
      <Shell />
    </HashRouter>
  );
}

function Shell() {
  const full = useLocation().pathname.startsWith('/workout/');
  const firstRunDone = useApp((s) => s.settings?.firstRunDone ?? true);
  if (!firstRunDone)
    return (
      <div className="app">
        <main>
          <FirstRun />
        </main>
        <Toast />
      </div>
    );
  return (
    <>
      <div className={`app${full ? ' full' : ''}`}>
        <main>
          <Routes>
            <Route path="/workout/:id" element={<WorkoutScreen />} />
            <Route path="/" element={<Train />} />
            <Route path="/programs" element={<Programs />} />
            <Route path="/programs/:id" element={<ProgramDetail />} />
            <Route path="/generate" element={<Generate />} />
            <Route path="/builder/new" element={<Builder />} />
            <Route path="/builder/:id" element={<Builder />} />
            <Route path="/progress" element={<Progress />} />
            <Route path="/progress/exercises" element={<ExerciseList />} />
            <Route path="/progress/exercise/:id" element={<ExerciseRecords />} />
            <Route path="/progress/bodyweight" element={<Bodyweight />} />
            <Route path="/progress/photos" element={<Photos />} />
            <Route path="/progress/history" element={<History />} />
            <Route path="/progress/strength" element={<Strength />} />
            <Route path="/progress/muscles" element={<Muscles />} />
            <Route path="/progress/trends" element={<Trends />} />
            <Route path="/progress/review" element={<YearReview />} />
            <Route
              path="*"
              element={
                <section className="screen">
                  <h1>Page not found</h1>
                  <Link className="link" to="/">
                    Go to Train
                  </Link>
                </section>
              }
            />
            <Route path="/settings" element={<SettingsScreen />} />
          </Routes>
        </main>
        {!full && <TabBar />}
        <Toast />
      </div>
    </>
  );
}
