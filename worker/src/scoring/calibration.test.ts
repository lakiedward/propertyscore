import { describe, expect, it } from 'vitest';

import { calibratedAddressScores } from './safety/safety.report.ts';
import { calibrate, calibrationSchema, parseCalibration } from './calibration.ts';
import { CATEGORY_KEYS } from './categories.ts';

const V3 = calibrationSchema.parse({
  safety: { neutral: 50, full_at: 63 },
  accessibility: { full_at: 63 },
  fifteen_minute: { full_at: 87 },
  green: { full_at: 77 },
  noise: { full_at: 83 },
  air: { full_at: 78 },
  health: { full_at: 93 },
});

describe('calibrate', () => {
  it('turns the anchor into 100 and stretches below it in proportion', () => {
    const p97 = calibrationSchema.parse({ accessibility: { full_at: 72 } });
    expect(calibrate('accessibility', 72, p97)).toBe(100);
    expect(calibrate('accessibility', 36, p97)).toBe(50);
    expect(calibrate('accessibility', 63, V3)).toBe(100);
    expect(calibrate('air', 71, V3)).toBe(91);
  });

  it('stretches safety only above its neutral start', () => {
    const p97 = calibrationSchema.parse({ safety: { neutral: 50, full_at: 71 } });
    expect(calibrate('safety', 60, p97)).toBe(74);
    expect(calibrate('safety', 40, p97)).toBe(40);
    expect(calibrate('safety', 50, V3)).toBe(50);
    expect(calibrate('safety', 60, V3)).toBe(88);
  });

  it('never goes past 100, never below 0 and never lowers a score', () => {
    for (const key of CATEGORY_KEYS) {
      let previous = -1;
      for (let score = 0; score <= 100; score += 1) {
        const calibrated = calibrate(key, score, V3) ?? -1;
        expect(calibrated).toBeGreaterThanOrEqual(score);
        expect(calibrated).toBeLessThanOrEqual(100);
        expect(calibrated).toBeGreaterThanOrEqual(previous);
        previous = calibrated;
      }
    }
    expect(calibrate('accessibility', 100, V3)).toBe(100);
  });

  it('leaves the categories without an anchor, missing scores and v3–v4 formulas unchanged', () => {
    expect(calibrate('education', 64, V3)).toBe(64);
    expect(calibrate('industry', 37, V3)).toBe(37);
    expect(calibrate('green', null, V3)).toBeNull();
    expect(calibrate('green', 40, parseCalibration({ green: { small_min_ha: 0.2 } }))).toBe(40);
    expect(parseCalibration({ accessibility: {}, green: {} })).toBeNull();
  });

  it('refuses anchors outside 0–100 and a safety anchor under its neutral start', () => {
    expect(() => parseCalibration({ calibration: { air: { full_at: 0 } } })).toThrow();
    expect(() => parseCalibration({ calibration: { air: { full_at: 120 } } })).toThrow();
    expect(() =>
      parseCalibration({ calibration: { safety: { neutral: 50, full_at: 45 } } }),
    ).toThrow();
  });
});

describe('calibratedAddressScores', () => {
  it('moves the day, night and total safety of the address to the national scale and keeps the stretch apart', () => {
    expect(calibratedAddressScores({ day: 60, night: 54, total: 58 }, V3)).toEqual({
      day: 88,
      night: 65,
      total: 81,
      scale: { day: 28, night: 11 },
    });
  });

  it('keeps the scores without a calibration (v3–v4)', () => {
    expect(calibratedAddressScores({ day: 60, night: 54, total: 58 }, null)).toEqual({
      day: 60,
      night: 54,
      total: 58,
    });
  });
});
