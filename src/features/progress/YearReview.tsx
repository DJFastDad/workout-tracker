import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getYearReview } from '../../data/review';
import { BackHeader } from './BackHeader';
import { useUnit, useApp } from '../store';
import { formatWeight } from '../../domain/units';
import { renderShareCard, type ShareCard } from '../../lib/shareImage';
import { saveFile } from '../../lib/files';

export function YearReview() {
  const unit = useUnit();
  const toast = useApp((s) => s.showToast);
  const [year, setYear] = useState<number | undefined>();
  const data = useLiveQuery(() => getYearReview(year), [year]);
  if (!data) return null;
  const r = data.review;

  const save = async (card: ShareCard, name: string) => {
    try {
      await saveFile(`${name}.png`, await renderShareCard(card), 'image/png');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the image.');
    }
  };

  if (!r)
    return (
      <section className="screen">
        <BackHeader title="Year in review" />
        <div className="card">
          <p>No finished workouts yet.</p>
          <p className="muted">Finish a workout and your year appears here.</p>
        </div>
      </section>
    );

  const name = (id: string) => data.names[id] ?? 'Unknown exercise';
  const cards: { key: string; card: ShareCard }[] = [
    {
      key: 'totals',
      card: {
        eyebrow: `${r.year} in review`,
        title: `${r.workouts} workouts`,
        stats: [
          { label: 'Sets', value: String(r.sets) },
          { label: 'Reps', value: r.reps.toLocaleString() },
          { label: 'Volume', value: formatWeight(r.volumeKg, unit) },
          { label: 'Hours', value: String(r.hours) },
        ],
      },
    },
    {
      key: 'lifts',
      card: {
        eyebrow: `${r.year} most trained`,
        title: 'Top lifts',
        lines: r.topLifts.map((l, i) => `${i + 1}. ${name(l.exerciseId)} (${l.sets} sets)`),
      },
    },
    {
      key: 'prs',
      card: {
        eyebrow: `${r.year} strongest`,
        title: `${r.prCount} records`,
        lines: r.biggestPrs.map(
          (p) => `${name(p.exerciseId)}: ${formatWeight(p.e1rmKg, unit)} e1RM`,
        ),
      },
    },
    {
      key: 'streak',
      card: {
        eyebrow: `${r.year} consistency`,
        title: `${r.longestWeekStreak} week streak`,
        stats: [
          { label: 'Training days', value: String(r.trainingDays) },
          { label: 'Workouts', value: String(r.workouts) },
        ],
      },
    },
  ];

  return (
    <section className="screen">
      <BackHeader title="Year in review" />
      {data.years.length > 1 && (
        <label className="stack">
          <span className="muted">Year</span>
          <select value={r.year} onChange={(e) => setYear(Number(e.target.value))}>
            {data.years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        </label>
      )}
      <div className="swipe" data-testid="review-cards">
        {cards.map(({ key, card }) => (
          <article className="card swipe-card" key={key} aria-label={card.title}>
            <p className="muted">{card.eyebrow}</p>
            <h2>{card.title}</h2>
            {card.stats && (
              <div className="grid2">
                {card.stats.map((s) => (
                  <div key={s.label}>
                    <span>{s.label}</span>
                    {s.value}
                  </div>
                ))}
              </div>
            )}
            {card.lines && (
              <ol className="plain">
                {card.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
            )}
            {card.lines?.length === 0 && <p className="muted">Nothing to show yet.</p>}
            <button onClick={() => void save(card, `lifting-${r.year}-${key}`)}>Save image</button>
          </article>
        ))}
      </div>
      <p className="muted">Swipe sideways for more cards. Images are made on this device.</p>
    </section>
  );
}
