import { share } from '../config';

export interface ShareCard {
  eyebrow: string;
  title: string;
  stats?: { label: string; value: string }[];
  lines?: string[];
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ');
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      out.push(line);
      line = w;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** Draws a card to a PNG. Everything stays on the device; nothing is uploaded. */
export async function renderShareCard(card: ShareCard): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = share.widthPx;
  canvas.height = share.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot draw images.');
  const pad = 80;
  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillStyle = share.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = share.accent;
  ctx.fillRect(0, 0, canvas.width, 18);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = share.accent;
  ctx.font = `600 38px ${font}`;
  ctx.fillText(card.eyebrow.toUpperCase(), pad, 150);

  ctx.fillStyle = share.text;
  ctx.font = `700 84px ${font}`;
  let y = 270;
  for (const l of wrap(ctx, card.title, canvas.width - pad * 2).slice(0, 3)) {
    ctx.fillText(l, pad, y);
    y += 100;
  }

  y += 40;
  const stats = card.stats ?? [];
  const colW = (canvas.width - pad * 2) / 2;
  stats.slice(0, 6).forEach((s, i) => {
    const x = pad + (i % 2) * colW;
    const sy = y + Math.floor(i / 2) * 210;
    ctx.fillStyle = share.muted;
    ctx.font = `500 34px ${font}`;
    ctx.fillText(s.label, x, sy);
    ctx.fillStyle = share.text;
    ctx.font = `700 76px ${font}`;
    ctx.fillText(s.value, x, sy + 85);
  });
  y += Math.ceil(Math.min(stats.length, 6) / 2) * 210;

  ctx.font = `500 42px ${font}`;
  for (const l of card.lines ?? []) {
    if (y > canvas.height - 150) break;
    ctx.fillStyle = share.text;
    ctx.fillText(l, pad, y + 40);
    y += 70;
  }

  ctx.fillStyle = share.muted;
  ctx.font = `500 30px ${font}`;
  ctx.fillText('Lifting Tracker', pad, canvas.height - 70);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))),
      'image/png',
    ),
  );
}
