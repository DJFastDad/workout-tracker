import { useRef, useState } from 'react';
import { format } from 'date-fns';
import { useApp, useUnit } from './store';
import { applyTheme } from './theme';
import { Sheet } from '../components/Sheet';
import { WeightInput } from '../components/WeightInput';
import { NumField } from '../components/NumField';
import { saveFile } from '../lib/files';
import {
  backupFilename,
  eraseAll,
  exportAll,
  importBackup,
  markBackedUp,
  parseBackup,
  setsToCsv,
  TABLE_NAMES,
  type BackupPreview,
} from '../data/backup';
import { rebuildDerivedData } from '../data/derived';
import { settingsRepo } from '../data/repo';
import { defaults, progression, programFinish } from '../config';
import { lbToKg } from '../domain/units';
import { title } from '../domain/format';
import type { Sex, Theme, Unit } from '../data/types';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function SettingsScreen() {
  const { settings, storage, patchSettings, setSettings, showToast } = useApp();
  const unit = useUnit();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [erasing, setErasing] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  if (!settings) return null;

  const setTheme = async (theme: Theme) => {
    await patchSettings({ theme });
    applyTheme({ theme, largeText: settings.largeText });
  };
  const setLarge = async (largeText: boolean) => {
    await patchSettings({ largeText });
    applyTheme({ theme: settings.theme, largeText });
  };

  const inventory = [...settings.plateInventory].sort((a, b) => b.kg - a.kg);
  const setInventory = (next: typeof inventory) => patchSettings({ plateInventory: next });
  const resetPlates = () =>
    setInventory(
      (unit === 'lb' ? defaults.plateInventoryLb.map(lbToKg) : defaults.plateInventoryKg).map(
        (kg) => ({
          kg,
          count: null,
        }),
      ),
    );

  const lastBackup = settings.lastBackupAt
    ? new Date(settings.lastBackupAt).toLocaleDateString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'never';

  const doExport = async () => {
    setBusy(true);
    try {
      const data = await exportAll();
      await saveFile(backupFilename(), JSON.stringify(data), 'application/json');
      await markBackedUp();
      setSettings(await settingsRepo.get());
      showToast('Backup saved');
    } finally {
      setBusy(false);
    }
  };

  const doCsv = async () => {
    await saveFile(
      `lifting-sets-${format(new Date(), 'yyyy-MM-dd')}.csv`,
      await setsToCsv(),
      'text/csv',
    );
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPreview(parseBackup(await file.text()));
    if (fileInput.current) fileInput.current.value = '';
  };

  const doImport = async (mode: 'replace' | 'merge') => {
    if (!preview?.data) return;
    setBusy(true);
    try {
      const r = await importBackup(preview.data, mode, {
        beforeReplace: async () => {
          const safety = await exportAll();
          await saveFile(
            `lifting-safety-backup-${format(new Date(), 'yyyy-MM-dd-HHmm')}.json`,
            JSON.stringify(safety),
            'application/json',
          );
        },
      });
      const fresh = await settingsRepo.get();
      setSettings(fresh);
      applyTheme(fresh);
      setPreview(null);
      const added = Object.values(r.added).reduce((a, b) => a + (b ?? 0), 0);
      showToast(mode === 'replace' ? 'Backup restored' : `Merged ${added} new records`);
    } catch {
      showToast('Restore failed. Nothing was changed.');
    } finally {
      setBusy(false);
    }
  };

  const doRebuild = async () => {
    setBusy(true);
    const r = await rebuildDerivedData();
    setBusy(false);
    showToast(`Recomputed records for ${r.exercises} exercises`);
  };

  const doErase = async () => {
    await eraseAll();
    setErasing(false);
    setConfirmText('');
    // Reload so the app re-seeds exercises and programs from scratch.
    window.location.reload();
  };

  const toggleRow = (label: string, on: boolean, set: (v: boolean) => void) => (
    <div className="row">
      <span>{label}</span>
      <button aria-pressed={on} className="seg-one" onClick={() => set(!on)}>
        {on ? 'On' : 'Off'}
      </button>
    </div>
  );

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
        <h2>Units and look</h2>
        <div className="row">
          <span id="unit-label">Units</span>
          <div className="seg" role="group" aria-labelledby="unit-label">
            {(['kg', 'lb'] as Unit[]).map((u) => (
              <button
                key={u}
                aria-pressed={settings.unit === u}
                onClick={() => patchSettings({ unit: u })}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span id="theme-label">Theme</span>
          <div className="seg" role="group" aria-labelledby="theme-label">
            {(['light', 'dark', 'system'] as Theme[]).map((t) => (
              <button key={t} aria-pressed={settings.theme === t} onClick={() => setTheme(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>
        {toggleRow('Large text', settings.largeText, setLarge)}
        <label className="row">
          <span>Week starts on</span>
          <select
            aria-label="Week starts on"
            value={settings.weekStartDay}
            onChange={(e) => patchSettings({ weekStartDay: Number(e.target.value) })}
            style={{ width: 'auto' }}
          >
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="card">
        <h2>Training</h2>
        <div className="row">
          <span>Default bar</span>
          <div style={{ width: 110 }}>
            <WeightInput
              valueKg={settings.defaultBarKg}
              unit={unit}
              label="Default bar"
              onChangeKg={(kg) => kg && kg > 0 && patchSettings({ defaultBarKg: kg })}
            />
          </div>
        </div>
        <div className="row">
          <span>Default rest (seconds)</span>
          <div style={{ width: 110 }}>
            <NumField
              label="Default rest in seconds"
              min={0}
              max={1800}
              value={settings.defaultRestSec}
              onChange={(n) => patchSettings({ defaultRestSec: n ?? 0 })}
            />
          </div>
        </div>
        {toggleRow('Rest timer sound', settings.restSound, (v) => patchSettings({ restSound: v }))}
        {toggleRow('Rest timer vibration', settings.restVibrate, (v) =>
          patchSettings({ restVibrate: v }),
        )}
        <div className="row">
          <span>Upper body step (kg)</span>
          <div style={{ width: 110 }}>
            <NumField
              label="Upper body increment in kg"
              decimal
              min={0.25}
              max={25}
              value={settings.incrementUpperKg ?? null}
              onChange={(n) => patchSettings({ incrementUpperKg: n })}
            />
          </div>
        </div>
        <div className="row">
          <span>Lower body step (kg)</span>
          <div style={{ width: 110 }}>
            <NumField
              label="Lower body increment in kg"
              decimal
              min={0.25}
              max={25}
              value={settings.incrementLowerKg ?? null}
              onChange={(n) => patchSettings({ incrementLowerKg: n })}
            />
          </div>
        </div>
        <p className="muted">
          Blank uses {progression.upperIncrementKg} kg upper and {progression.lowerIncrementKg} kg
          lower (also {programFinish.upperBumpKg} / {programFinish.lowerBumpKg} kg when you start
          another cycle). Used by auto progression and next cycle.
        </p>
      </div>

      <div className="card">
        <h2>Plates</h2>
        <p className="muted">
          Plates you own, per side. Leave the count empty for as many as needed.
        </p>
        {inventory.map((p, i) => (
          <div className="row" key={i}>
            <div style={{ width: 90 }}>
              <WeightInput
                valueKg={p.kg}
                unit={unit}
                label={`Plate ${i + 1} weight`}
                onChangeKg={(kg) =>
                  kg &&
                  kg > 0 &&
                  setInventory(inventory.map((x, k) => (k === i ? { ...x, kg } : x)))
                }
              />
            </div>
            <div style={{ width: 90 }}>
              <NumField
                label={`Plate ${i + 1} count per side`}
                min={0}
                max={20}
                value={p.count}
                onChange={(n) =>
                  setInventory(inventory.map((x, k) => (k === i ? { ...x, count: n } : x)))
                }
              />
            </div>
            <button
              className="danger"
              aria-label={`Remove plate ${i + 1}`}
              onClick={() => setInventory(inventory.filter((_, k) => k !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        <div className="actions">
          <button
            onClick={() =>
              setInventory([...inventory, { kg: unit === 'lb' ? lbToKg(2.5) : 1.25, count: null }])
            }
          >
            Add plate
          </button>
          <button onClick={resetPlates}>Reset to standard {unit} plates</button>
        </div>
      </div>

      <div className="card">
        <h2>Profile</h2>
        <p className="muted">
          Only used to work out your Strength Score. All optional, never leaves this device.
        </p>
        <div className="row">
          <span id="sex-label">Sex</span>
          <div className="seg" role="group" aria-labelledby="sex-label">
            {(['male', 'female', 'unspecified'] as Sex[]).map((s) => (
              <button
                key={s}
                aria-pressed={settings.sex === s}
                onClick={() => patchSettings({ sex: s })}
              >
                {s === 'unspecified' ? 'Skip' : title(s)}
              </button>
            ))}
          </div>
        </div>
        <div className="row">
          <span>Birth year</span>
          <div style={{ width: 110 }}>
            <NumField
              label="Birth year"
              min={1900}
              max={new Date().getFullYear()}
              value={settings.birthYear}
              onChange={(n) => patchSettings({ birthYear: n && n > 1900 ? n : null })}
            />
          </div>
        </div>
        <div className="row">
          <span>Bodyweight</span>
          <div style={{ width: 110 }}>
            <WeightInput
              valueKg={settings.bodyweightKg}
              unit={unit}
              label="Bodyweight"
              onChangeKg={(kg) => patchSettings({ bodyweightKg: kg && kg > 0 ? kg : null })}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Reminders</h2>
        <p className="muted">
          These show as cards on the Train screen when you open the app. A Home Screen web app on
          iPhone cannot wake itself to send a notification, so nothing is pushed.
        </p>
        {toggleRow(
          'Weekly preview on the first day of the week',
          settings.reminders.weeklyPreview,
          (v) => patchSettings({ reminders: { ...settings.reminders, weeklyPreview: v } }),
        )}
        <label className="row">
          <span>Daily workout reminder</span>
          <input
            type="time"
            aria-label="Daily reminder time"
            className="text"
            style={{ width: 'auto' }}
            value={settings.reminders.dailyTime ?? ''}
            onChange={(e) =>
              patchSettings({
                reminders: { ...settings.reminders, dailyTime: e.target.value || null },
              })
            }
          />
        </label>
      </div>

      <div className="card">
        <h2>Backup</h2>
        <p className="muted" data-testid="last-backup">
          Last backup: {lastBackup}. Your data lives only on this device, so keep a backup somewhere
          else.
        </p>
        <div className="actions">
          <button className="primary" disabled={busy} onClick={doExport}>
            Export backup
          </button>
          <button disabled={busy} onClick={() => fileInput.current?.click()}>
            Restore from file
          </button>
          <button onClick={doCsv}>Export sets as CSV</button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Choose backup file"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <div className="row">
          <span>Storage</span>
          <span className="muted" data-testid="storage-status">
            {storage === 'persisted'
              ? 'Persistent'
              : storage === 'denied'
                ? 'Not persistent'
                : 'Unsupported'}
          </span>
        </div>
      </div>

      <div className="card">
        <h2>Data</h2>
        <div className="actions">
          <button disabled={busy} onClick={doRebuild}>
            Rebuild derived data
          </button>
          <button className="danger" onClick={() => setErasing(true)}>
            Erase all data
          </button>
        </div>
        <p className="muted">Rebuild recomputes records, e1RM and flags from your logged sets.</p>
      </div>

      <div className="card">
        <h2>About</h2>
        <p className="muted">
          Lifting Tracker 0.1. Everything is stored in this browser on your device. There are no
          accounts, no servers and no network requests after the app loads. Strength standards are
          approximate and can be edited in the source.
        </p>
      </div>

      {preview && (
        <Sheet title="Restore backup" onClose={() => setPreview(null)}>
          {!preview.ok ? (
            <p role="alert">{preview.error}</p>
          ) : (
            <>
              <p>
                Backup from{' '}
                {preview.exportedAt
                  ? new Date(preview.exportedAt).toLocaleString()
                  : 'an unknown date'}{' '}
                contains:
              </p>
              <table className="data" data-testid="backup-counts">
                <tbody>
                  {TABLE_NAMES.filter((n) => (preview.counts[n] ?? 0) > 0).map((n) => (
                    <tr key={n}>
                      <td>{title(n.replace(/([A-Z])/g, '_$1').toLowerCase())}</td>
                      <td className="n">{preview.counts[n]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">
                Replace everything swaps this device's data for the backup (a safety backup of the
                current data is saved first). Merge adds only what is missing and keeps your current
                settings.
              </p>
              <div className="stack">
                <button className="primary" disabled={busy} onClick={() => doImport('merge')}>
                  Merge
                </button>
                <button className="danger" disabled={busy} onClick={() => doImport('replace')}>
                  Replace everything
                </button>
              </div>
            </>
          )}
        </Sheet>
      )}

      {erasing && (
        <Sheet title="Erase all data" onClose={() => setErasing(false)}>
          <p>
            This deletes every workout, program, photo and setting on this device. It cannot be
            undone. Export a backup first if you might want anything back.
          </p>
          <label className="stack">
            <span className="muted">Type DELETE to confirm</span>
            <input
              className="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
            />
          </label>
          <div className="actions">
            <button className="danger" disabled={confirmText !== 'DELETE'} onClick={doErase}>
              Erase everything
            </button>
            <button onClick={() => setErasing(false)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </section>
  );
}
