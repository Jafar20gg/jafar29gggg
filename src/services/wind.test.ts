import { describe, it, expect } from 'vitest';
import { windToMs, computeWindCorrection } from './wind';
import type { WeatherSettings } from '../types';

describe('Wind and Ballistic Correction Service', () => {
  it('converts units correctly to m/s', () => {
    expect(windToMs(10, 'm/s')).toBe(10);
    expect(windToMs(36, 'km/h')).toBeCloseTo(10, 2);
    expect(windToMs(10, 'knots')).toBeCloseTo(5.14, 2);
    expect(windToMs(10, 'mph')).toBeCloseTo(4.47, 2);
  });

  it('calculates pure headwind when wind blows directly towards the gun (from target azimuth)', () => {
    // Gun firing North (azimuth 0). Wind comes FROM North (0 deg) -> blowing South towards gun -> pure headwind
    const weather: WeatherSettings = {
      enabled: true,
      windSpeed: 10,
      windUnit: 'm/s',
      windDirectionDeg: 0,
      dataSource: 'manual_observation',
      isAdvisoryOnly: true,
    };

    const corr = computeWindCorrection({
      weather,
      azimuthDeg: 0,
      azimuthMils: 0,
      horizontalDistance: 1000,
      timeOfFlight: 20,
      milsPerCircle: 6400,
    });

    expect(corr.active).toBe(true);
    expect(corr.windMs).toBe(10);
    expect(corr.headMs).toBeCloseTo(10, 2); // Pure headwind
    expect(corr.crossMs).toBeCloseTo(0, 2); // No lateral drift
    expect(corr.driftM).toBeCloseTo(0, 2);
    expect(corr.azimuthCorrMils).toBeCloseTo(0, 2);
    // Range shift is negative (lands short), so dial-in range correction must be positive
    expect(corr.rangeShiftM).toBeLessThan(0);
    expect(corr.rangeCorrM).toBeGreaterThan(0);
  });

  it('calculates pure tailwind when wind blows along firing line', () => {
    // Gun firing North (azimuth 0). Wind comes FROM South (180 deg) -> blowing North -> pure tailwind
    const weather: WeatherSettings = {
      enabled: true,
      windSpeed: 10,
      windUnit: 'm/s',
      windDirectionDeg: 180,
      dataSource: 'manual_observation',
      isAdvisoryOnly: true,
    };

    const corr = computeWindCorrection({
      weather,
      azimuthDeg: 0,
      azimuthMils: 0,
      horizontalDistance: 1000,
      timeOfFlight: 20,
      milsPerCircle: 6400,
    });

    expect(corr.active).toBe(true);
    expect(corr.headMs).toBeCloseTo(-10, 2); // Negative headwind = Tailwind
    expect(corr.crossMs).toBeCloseTo(0, 2);
    expect(corr.rangeShiftM).toBeGreaterThan(0); // Lands further
    expect(corr.rangeCorrM).toBeLessThan(0); // Aim shorter
  });

  it('calculates crosswind from left (wind from 270 deg, firing 0 deg) and applies right deflection', () => {
    // Gun firing North (azimuth 0). Wind from West (270 deg) -> pushes shell to the RIGHT (East)
    const weather: WeatherSettings = {
      enabled: true,
      windSpeed: 10,
      windUnit: 'm/s',
      windDirectionDeg: 270,
      dataSource: 'manual_observation',
      isAdvisoryOnly: true,
    };

    const corr = computeWindCorrection({
      weather,
      azimuthDeg: 0,
      azimuthMils: 0,
      horizontalDistance: 1000,
      timeOfFlight: 25,
      milsPerCircle: 6400,
    });

    expect(corr.active).toBe(true);
    expect(corr.crossMs).toBeCloseTo(10, 2); // Wind pushes to right
    expect(corr.driftM).toBeGreaterThan(0); // Drifts right
    // Aim compensation must steer LEFT (negative azimuth correction or near 6400)
    expect(corr.azimuthCorrDeg).toBeLessThan(0);
    expect(corr.correctedAzimuthMils).toBeGreaterThan(6000); // 6400 - correction
  });

  it('returns inactive unchanged values when weather is disabled', () => {
    const weather: WeatherSettings = {
      enabled: false,
      windSpeed: 15,
      windUnit: 'm/s',
      windDirectionDeg: 90,
      dataSource: 'manual_observation',
      isAdvisoryOnly: true,
    };

    const corr = computeWindCorrection({
      weather,
      azimuthDeg: 45,
      azimuthMils: 800,
      horizontalDistance: 1500,
      timeOfFlight: 22,
      milsPerCircle: 6400,
    });

    expect(corr.active).toBe(false);
    expect(corr.correctedAzimuthDeg).toBe(45);
    expect(corr.correctedAzimuthMils).toBe(800);
    expect(corr.correctedRangeM).toBe(1500);
  });
});
