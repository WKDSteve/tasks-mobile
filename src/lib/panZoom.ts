// Moving and zooming the drawn competence map: one finger moves it, two fingers zoom it about the point between them,
// a touch that hardly moved is a tap. Pure (no element), so the gestures are tested without a phone; the view feeds it
// pointer events and draws `view`.

export interface View {
  x: number;
  y: number;
  k: number;
}

export const MIN_K = 0.25;
export const MAX_K = 3;
/** A touch that moved less than this (px) is a tap. */
export const TAP_SLOP = 10;

interface Point {
  x: number;
  y: number;
}

const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

/** `view` zoomed to `k` about the point `p` (in the coordinates of the screen): that point stays where it is. */
export function zoomAbout(view: View, k: number, p: Point): View {
  const next = clampK(k);
  const f = next / view.k;
  return { x: p.x - (p.x - view.x) * f, y: p.y - (p.y - view.y) * f, k: next };
}

/**
 * The zoom of one wheel event, from how far it turned (`deltaMode` 0 pixels, 1 lines, 2 pages): a notch of a mouse
 * (about 100 px) zooms by about a fifth, a pinch on a trackpad (many small steps) smoothly, one event at most by half.
 * A turn across (`deltaY` 0, scrolling sideways) zooms not at all: 1.
 */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1);
  return Math.exp(-Math.max(-200, Math.min(200, px)) / 500);
}

/** The view that shows the whole map (`w`×`h`) in a viewport of `vw`×`vh`, never larger than 1:1, centred across. */
export function fit(w: number, h: number, vw: number, vh: number): View {
  if (w <= 0 || h <= 0 || vw <= 0 || vh <= 0) return { x: 0, y: 0, k: 1 };
  const k = clampK(Math.min(1, vw / w, vh / h));
  return { x: (vw - w * k) / 2, y: 0, k };
}

export class PanZoom {
  view: View;
  private readonly down = new Map<number, Point>();
  private start: { view: View; a: Point; b: Point | null } | null = null;
  private moved = 0;
  private multi = false;

  constructor(view: View = { x: 0, y: 0, k: 1 }) {
    this.view = view;
  }

  /** A finger (or the mouse) goes down at `p`. */
  pointerDown(id: number, p: Point): void {
    this.down.set(id, p);
    if (this.down.size === 1) {
      this.moved = 0;
      this.multi = false;
    } else this.multi = true;
    this.anchor();
  }

  /** A finger moves; returns whether the view changed. */
  pointerMove(id: number, p: Point): boolean {
    const was = this.down.get(id);
    if (!was || !this.start) return false;
    this.down.set(id, p);
    const [a, b] = [...this.down.values()];
    if (a === undefined) return false;
    if (this.start.b === null || b === undefined) {
      this.moved = Math.max(this.moved, Math.hypot(a.x - this.start.a.x, a.y - this.start.a.y));
      this.view = { ...this.start.view, x: this.start.view.x + a.x - this.start.a.x, y: this.start.view.y + a.y - this.start.a.y };
      return true;
    }
    const d0 = Math.hypot(this.start.b.x - this.start.a.x, this.start.b.y - this.start.a.y);
    const d1 = Math.hypot(b.x - a.x, b.y - a.y);
    const m0 = { x: (this.start.a.x + this.start.b.x) / 2, y: (this.start.a.y + this.start.b.y) / 2 };
    const m1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const zoomed = zoomAbout(this.start.view, d0 > 0 ? (this.start.view.k * d1) / d0 : this.start.view.k, m0);
    this.view = { x: zoomed.x + m1.x - m0.x, y: zoomed.y + m1.y - m0.y, k: zoomed.k };
    return true;
  }

  /** A finger lifts (or the touch is cancelled); returns whether it was a tap (one finger, hardly moved). */
  pointerUp(id: number, cancelled = false): boolean {
    if (!this.down.delete(id)) return false;
    const tap = !cancelled && this.down.size === 0 && !this.multi && this.moved < TAP_SLOP;
    this.anchor();
    return tap;
  }

  /** Zoom by `factor` about `p` (the wheel of a mouse, the buttons). */
  zoomBy(factor: number, p: Point): void {
    this.view = zoomAbout(this.view, this.view.k * factor, p);
    this.anchor();
  }

  /** The fingers down now become the start of the gesture (a second one joins, one lifts). */
  private anchor(): void {
    const [a, b] = [...this.down.values()];
    this.start = a === undefined ? null : { view: this.view, a, b: b ?? null };
  }
}
