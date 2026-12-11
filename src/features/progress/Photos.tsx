import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { addPhoto, deletePhoto, listPhotos } from '../../data/progress';
import { BackHeader } from './BackHeader';
import { Sheet } from '../../components/Sheet';
import { useApp } from '../store';
import { progressView } from '../../config';

/** Object URLs for the stored blobs, released when the list changes. */
function useUrls(blobs: { id: string; blob: Blob }[] | undefined): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!blobs) return;
    const next = Object.fromEntries(blobs.map((b) => [b.id, URL.createObjectURL(b.blob)]));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setUrls(next);
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u));
  }, [blobs]);
  return urls;
}

export function Photos() {
  const photos = useLiveQuery(listPhotos, []);
  const urls = useUrls(photos);
  const toast = useApp((s) => s.showToast);
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const byId = useMemo(() => new Map((photos ?? []).map((p) => [p.id, p])), [photos]);
  if (photos === undefined) return null;
  const date = (iso: string) =>
    new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });

  const toggle = (id: string) =>
    setSelected((s) =>
      s.includes(id)
        ? s.filter((x) => x !== id)
        : s.length >= progressView.compareMax
          ? s
          : [...s, id],
    );

  const onFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) {
      if (!f.type.startsWith('image/')) {
        toast('That file is not an image');
        continue;
      }
      await addPhoto(f, '');
    }
    if (input.current) input.current.value = '';
  };

  const shown = selected.map((id) => byId.get(id)).filter((p) => p !== undefined);
  return (
    <section className="screen">
      <BackHeader title="Photos" />
      <p className="muted">
        Stored only on this device. They are never uploaded, but they are included in a backup file.
      </p>
      <div className="actions">
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          aria-label="Choose photos"
          onChange={(e) => onFiles(e.target.files)}
        />
        <button className="primary" onClick={() => input.current?.click()}>
          Add photo
        </button>
        <button
          disabled={selected.length < progressView.compareMin}
          onClick={() => setComparing(true)}
        >
          Compare ({selected.length})
        </button>
      </div>
      {photos.length === 0 ? (
        <div className="card">
          <p>No photos yet.</p>
        </div>
      ) : (
        <>
          <p className="muted">
            Tap to select {progressView.compareMin} to {progressView.compareMax} for a side-by-side
            view. Press and hold is not needed: use Open to see one larger.
          </p>
          <div className="photos" data-testid="photo-grid">
            {photos.map((p) => (
              <div key={p.id}>
                <button
                  aria-pressed={selected.includes(p.id)}
                  aria-label={`Select photo from ${date(p.takenAt)}`}
                  onClick={() => toggle(p.id)}
                  style={{ width: '100%' }}
                >
                  {urls[p.id] && (
                    <img src={urls[p.id]} alt={`Progress photo, ${date(p.takenAt)}`} />
                  )}
                </button>
                <div className="row">
                  <span className="muted">{date(p.takenAt)}</span>
                  <button className="link" onClick={() => setOpen(p.id)}>
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {comparing && (
        <Sheet title="Compare" onClose={() => setComparing(false)}>
          <div className={`compare n${shown.length}`}>
            {shown.map((p) => (
              <figure key={p.id}>
                {urls[p.id] && <img src={urls[p.id]} alt={`Progress photo, ${date(p.takenAt)}`} />}
                <figcaption className="muted">{date(p.takenAt)}</figcaption>
              </figure>
            ))}
          </div>
        </Sheet>
      )}
      {open && byId.get(open) && (
        <Sheet title={date(byId.get(open)!.takenAt)} onClose={() => setOpen(null)}>
          {urls[open] && (
            <img
              src={urls[open]}
              alt="Progress photo"
              style={{ width: '100%', borderRadius: 10 }}
            />
          )}
          <button
            className="danger"
            onClick={async () => {
              await deletePhoto(open);
              setSelected((s) => s.filter((x) => x !== open));
              setOpen(null);
            }}
          >
            Delete photo
          </button>
        </Sheet>
      )}
    </section>
  );
}
