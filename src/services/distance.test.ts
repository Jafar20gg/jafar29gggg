import { describe, it, expect } from 'vitest';
import { distanceBreakdown } from './distance';
import { parseAdvisorJson } from './aiAdvisor';

describe('exact distance maths', () => {
  it('3-4-5 triangle, bearing and mils', () => {
    const d = distanceBreakdown({ x: 1000, z: 1000, alt: 10 }, { x: 1300, z: 1400, alt: 30 }, 6400);
    expect(d.horizontal).toBe(500);
    expect(d.heightDifference).toBe(20);
    expect(d.azimuthDeg).toBeCloseTo(36.8699, 3);
    expect(d.azimuthMils).toBeCloseTo((36.8699 / 360) * 6400, 2);
  });

  it('tests cardinal and diagonal directions (North, North-East, East, South, West)', () => {
    const o = { x: 5000, z: 5000 };
    // North (dx=0, dz>0)
    const n = distanceBreakdown(o, { x: 5000, z: 6000 }, 6400);
    expect(n.horizontal).toBe(1000);
    expect(n.azimuthDeg).toBe(0);
    expect(n.azimuthMils).toBe(0);

    // East (dx>0, dz=0)
    const e = distanceBreakdown(o, { x: 6000, z: 5000 }, 6400);
    expect(e.horizontal).toBe(1000);
    expect(e.azimuthDeg).toBe(90);
    expect(e.azimuthMils).toBe(1600);

    // South (dx=0, dz<0)
    const s = distanceBreakdown(o, { x: 5000, z: 4000 }, 6000);
    expect(s.horizontal).toBe(1000);
    expect(s.azimuthDeg).toBe(180);
    expect(s.azimuthMils).toBe(3000);

    // West (dx<0, dz=0)
    const w = distanceBreakdown(o, { x: 4000, z: 5000 }, 6000);
    expect(w.horizontal).toBe(1000);
    expect(w.azimuthDeg).toBe(270);
    expect(w.azimuthMils).toBe(4500);

    // Diagonal NE 45 degrees
    const ne = distanceBreakdown(o, { x: 6000, z: 6000 }, 6400);
    expect(ne.horizontal).toBeCloseTo(1414.21, 1);
    expect(ne.azimuthDeg).toBe(45);
    expect(ne.azimuthMils).toBe(800);
  });

  it('tests short (50m), medium (1500m), and long (8000m) distances with slant elevation', () => {
    const gun = { x: 2000, z: 2000, alt: 100 };

    // Short distance (50m)
    const shortTgt = { x: 2030, z: 2040, alt: 110 };
    const dShort = distanceBreakdown(gun, shortTgt, 6400);
    expect(dShort.horizontal).toBe(50);
    expect(dShort.heightDifference).toBe(10);
    expect(dShort.slant).toBeCloseTo(Math.sqrt(50 * 50 + 10 * 10), 2);

    // Medium distance (1500m)
    const medTgt = { x: 2900, z: 3200, alt: 180 };
    const dMed = distanceBreakdown(gun, medTgt, 6400);
    expect(dMed.horizontal).toBe(1500);
    expect(dMed.heightDifference).toBe(80);
    expect(dMed.slant).toBeCloseTo(Math.sqrt(1500 * 1500 + 80 * 80), 2);

    // Long distance (8000m)
    const longTgt = { x: 6800, z: 8400, alt: 40 };
    const dLong = distanceBreakdown(gun, longTgt, 6000);
    expect(dLong.horizontal).toBe(8000);
    expect(dLong.heightDifference).toBe(-60);
    expect(dLong.slant).toBeCloseTo(Math.sqrt(8000 * 8000 + 3600), 2);
  });
});

describe('AI reply parsing', () => {
  it('reads JSON even inside a code fence and rejects garbage', () => {
    const r = parseAdvisorJson('```json\n{"distance_m": 500, "azimuth_mils": 655.1, "notes": ["ok", 3]}\n```');
    expect(r).toEqual({ distance_m: 500, azimuth_mils: 655.1, notes: ['ok'] });
    expect(parseAdvisorJson('no json here')).toBeNull();
  });
});
