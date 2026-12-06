import { describe, expect, it } from 'vitest';
import { fit, MAX_K, MIN_K, PanZoom, wheelFactor, zoomAbout } from './panZoom';

describe('moving and zooming the map', () => {
  it('moves the map with one finger and counts a touch that hardly moved as a tap', () => {
    const pz = new PanZoom();
    pz.pointerDown(1, { x: 10, y: 10 });
    pz.pointerMove(1, { x: 13, y: 12 });
    expect(pz.pointerUp(1)).toBe(true);
    expect(pz.view).toEqual({ x: 3, y: 2, k: 1 });

    pz.pointerDown(1, { x: 0, y: 0 });
    pz.pointerMove(1, { x: 40, y: -20 });
    expect(pz.pointerUp(1)).toBe(false);
    expect(pz.view).toEqual({ x: 43, y: -18, k: 1 });
  });

  it('zooms with two fingers about the point between them, and that is no tap', () => {
    const pz = new PanZoom();
    pz.pointerDown(1, { x: 100, y: 100 });
    pz.pointerDown(2, { x: 200, y: 100 });
    pz.pointerMove(2, { x: 300, y: 100 });
    // The fingers moved apart from 100 to 200 px: twice the size, about the midpoint 150, which went on to 200.
    expect(pz.view.k).toBeCloseTo(2);
    expect(pz.view.x).toBeCloseTo(150 - 150 * 2 + 50);
    expect(pz.pointerUp(2)).toBe(false);
    // The finger left behind moves the map on from where the pinch stopped.
    const before = pz.view;
    pz.pointerMove(1, { x: 110, y: 100 });
    expect(pz.view.x).toBeCloseTo(before.x + 10);
    expect(pz.pointerUp(1)).toBe(false);
  });

  it('keeps the zoom within its bounds and the point under the wheel in place', () => {
    const z = zoomAbout({ x: 0, y: 0, k: 1 }, 2, { x: 50, y: 50 });
    expect(z).toEqual({ x: -50, y: -50, k: 2 });
    expect(zoomAbout(z, 100, { x: 0, y: 0 }).k).toBe(MAX_K);
    expect(zoomAbout(z, 0.001, { x: 0, y: 0 }).k).toBe(MIN_K);
    const pz = new PanZoom();
    pz.zoomBy(1.25, { x: 0, y: 0 });
    expect(pz.view.k).toBeCloseTo(1.25);
  });

  it('a cancelled touch is no tap, nor is a finger it never saw go down', () => {
    const pz = new PanZoom();
    pz.pointerDown(1, { x: 0, y: 0 });
    expect(pz.pointerUp(1, true)).toBe(false);
    expect(pz.pointerUp(7)).toBe(false);
  });

  it('fits the whole map into the viewport, never larger than 1:1, centred across', () => {
    expect(fit(656, 300, 328, 500)).toEqual({ x: 0, y: 0, k: 0.5 });
    expect(fit(100, 100, 300, 500)).toEqual({ x: 100, y: 0, k: 1 });
    expect(fit(0, 0, 300, 500)).toEqual({ x: 0, y: 0, k: 1 });
  });

  it('zooms with the wheel by how far it turned, and not at all when it turned across', () => {
    expect(wheelFactor(0)).toBe(1);
    expect(wheelFactor(-100)).toBeGreaterThan(1.15);
    expect(wheelFactor(100)).toBeCloseTo(1 / wheelFactor(-100));
    expect(wheelFactor(-2)).toBeLessThan(1.01);
    expect(wheelFactor(-3, 1)).toBeCloseTo(wheelFactor(-48));
    expect(wheelFactor(-10_000)).toBeCloseTo(Math.exp(200 / 500));
  });
});
