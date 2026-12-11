import { useState } from 'react';
import { Sheet } from './Sheet';
import { WeightInput } from './WeightInput';
import { plates } from '../domain/plates';
import { displayWeight, formatWeight } from '../domain/units';
import { useApp, useUnit } from '../features/store';

/** Shows which plates to load on each side of the bar for a target weight. */
export function PlateSheet({ initialKg, onClose }: { initialKg: number; onClose: () => void }) {
  const unit = useUnit();
  const settings = useApp((s) => s.settings);
  const [kg, setKg] = useState<number | null>(initialKg > 0 ? initialKg : null);
  if (!settings) return null;
  const bar = settings.defaultBarKg;
  const inventory = settings.plateInventory.map((p) => ({ weight: p.kg, count: p.count }));
  const r = kg === null ? null : plates(kg, bar, inventory);
  return (
    <Sheet title="Plate calculator" onClose={onClose}>
      <div className="stack">
        <label>
          Target weight
          <WeightInput valueKg={kg} unit={unit} onChangeKg={setKg} label="Target weight" />
        </label>
        <p className="muted">Bar: {formatWeight(bar, unit)}</p>
        {r && (
          <div data-testid="plate-result">
            {kg !== null && kg < bar ? (
              <p>The bar alone is {formatWeight(bar, unit)}.</p>
            ) : r.perSide.length === 0 ? (
              <p>Just the bar.</p>
            ) : (
              <p className="plates">
                Each side:{' '}
                {r.perSide.map((p, i) => (
                  <span className="plate" key={i}>
                    {displayWeight(p, unit)}
                  </span>
                ))}
              </p>
            )}
            {!r.exact && (
              <p className="warn">
                Can't load exactly {formatWeight(kg ?? 0, unit)} with your plates. Nearest:{' '}
                {r.below !== null && <>{formatWeight(r.below, unit)} below</>}
                {r.below !== null && r.above !== null && ', '}
                {r.above !== null && <>{formatWeight(r.above, unit)} above</>}.
              </p>
            )}
            <p>Total loaded: {formatWeight(r.total, unit)}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
