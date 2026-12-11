import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from '../components/Sheet';
import { importProgram, parseProgramImport, type ImportResult } from '../data/programs';
import { useApp } from './store';

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const [result, setResult] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useApp((s) => s.showToast);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 20_000_000)
      return setResult({ ok: false, error: 'This file is too large to be a program.' });
    setResult(await parseProgramImport(await file.text()));
  };

  const confirm = async () => {
    if (!result?.ok) return;
    setBusy(true);
    const id = await importProgram(result.tree);
    toast('Program imported');
    onClose();
    navigate(`/programs/${id}`);
  };

  const tree = result?.ok ? result.tree : null;
  const weeks = tree ? Math.max(...tree.days.map((d) => d.weekIndex)) + 1 : 0;
  const days = tree ? Math.max(...tree.days.map((d) => d.dayIndex)) + 1 : 0;

  return (
    <Sheet
      title="Import program"
      onClose={onClose}
      footer={
        tree ? (
          <button className="primary" disabled={busy} onClick={confirm}>
            Add to library
          </button>
        ) : undefined
      }
    >
      <p className="muted">Choose a program JSON file exported from this app.</p>
      <input
        type="file"
        accept="application/json,.json"
        aria-label="Program file"
        onChange={(e) => onFile(e.target.files?.[0])}
      />
      {result && !result.ok && (
        <p role="alert" className="danger">
          {result.error} Nothing was changed.
        </p>
      )}
      {tree && (
        <div className="card" data-testid="import-preview">
          <strong>{tree.title}</strong>
          <p className="muted">
            {weeks} weeks, {days} days a week, {tree.level}, {tree.goal}
          </p>
          <p>{tree.description}</p>
          {result?.ok && result.newExercises.length > 0 && (
            <p className="muted">
              New exercises will be created: {result.newExercises.join(', ')}.
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
