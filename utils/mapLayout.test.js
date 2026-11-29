import { describe, expect, it } from 'vitest';
import { mapBounds, placeLabels } from './mapLayout';

describe('mapBounds', () => {
  it('opens a single city up to a region around it', () => {
    const b = mapBounds([{ lat: 52, lng: 21 }], { pad: 0 });
    expect(b.north - b.south).toBe(5);
    expect(b.east - b.west).toBe(8);
    expect((b.north + b.south) / 2).toBe(52);
  });

  it('pads a spread of cities on every side', () => {
    const b = mapBounds([{ lat: 50, lng: 0 }, { lat: 60, lng: 20 }], { pad: 0.1 });
    expect(b.south).toBeCloseTo(49);
    expect(b.north).toBeCloseTo(61);
    expect(b.west).toBeCloseTo(-2);
    expect(b.east).toBeCloseTo(22);
  });

  it('stays on the map near the poles', () => {
    expect(mapBounds([{ lat: 79, lng: 179 }]).north).toBe(80);
  });
});

describe('placeLabels', () => {
  it('puts a label right of its dot', () => {
    const labels = placeLabels([
      { x: 100, y: 100, r: 5, label: 'Warsaw' },
      { x: 100, y: 200, r: 5, label: 'Krakow' },
    ]);
    expect(labels.map((l) => l.anchor)).toEqual(['start', 'start']);
  });

  it('moves it left when it would run into the next dot', () => {
    const [warsaw, lodz] = placeLabels([
      { x: 100, y: 100, r: 5, label: 'Warsaw' },
      { x: 130, y: 100, r: 5, label: 'Lodz' },
    ]);
    expect(warsaw.anchor).toBe('end');
    expect(lodz.anchor).toBe('start');
  });

  it('drops a label with no room on either side', () => {
    const labels = placeLabels([
      { x: 100, y: 100, r: 5, label: 'Brussels' },
      { x: 104, y: 102, r: 5, label: 'Forest' },
      { x: 40, y: 102, r: 5, label: 'Merksem' },
    ]);
    expect(labels.map((l) => l.anchor)).toEqual(['start', 'end', null]);
  });

  it('keeps labels inside the map', () => {
    const [edge] = placeLabels([{ x: 790, y: 50, r: 5, label: 'Krakow' }], { width: 800 });
    expect(edge.anchor).toBe('end');
  });
});
