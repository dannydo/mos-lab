import { describe, expect, it } from 'vitest';
import { PILLAR_SPECS } from './fm-simulator.constants';
import { FM_GUIDE_CATALOG } from './fm-guide-content-pillars';

function formatGuideReward(vnd: number): string {
  return vnd >= 1_000_000 ? `${(vnd / 1_000_000).toFixed(2)}M` : `${Math.round(vnd / 1000)}K`;
}

describe('FM_GUIDE_CATALOG coverage & structure', () => {
  it('covers every pillar spec with a dedicated pillar guide', () => {
    for (const pillar of PILLAR_SPECS) {
      const guide = FM_GUIDE_CATALOG[`pillar-${pillar.key}`];
      expect(guide, `Missing guide for pillar-${pillar.key}`).toBeDefined();
      expect(guide.title.length).toBeGreaterThan(0);
    }
  });

  it('has complete explanation, worked example, and Wings philosophy for every entry', () => {
    const entries = Object.values(FM_GUIDE_CATALOG);
    expect(entries.length).toBeGreaterThanOrEqual(25);
    for (const entry of entries) {
      expect(entry.badge.length).toBeGreaterThan(0);
      expect(entry.title.length).toBeGreaterThan(0);
      expect(entry.summary.length).toBeGreaterThan(0);
      expect(entry.howItWorks.length).toBeGreaterThan(0);
      expect(entry.example.lines.length).toBeGreaterThan(0);
      expect(entry.example.result.length).toBeGreaterThan(0);
      expect(entry.philosophy.length).toBeGreaterThan(0);
    }
  });

  it('uses canonical FAL (Fix · Adjust · Log) terminology with zero hallucinated Angry/Late labels', () => {
    for (const entry of Object.values(FM_GUIDE_CATALOG)) {
      const serialized = JSON.stringify(entry);
      expect(serialized, `Hallucinated FAL wording in ${entry.id}`).not.toMatch(/Angry|Fix\s*[·/,+-]\s*Late/i);
    }
    const falGuide = FM_GUIDE_CATALOG['pillar-fal'];
    expect(falGuide.title).toContain('Fix · Adjust · Log');
    expect(falGuide.summary).toContain('Fix');
    expect(falGuide.summary).toContain('Adjust');
    expect(falGuide.summary).toContain('Log');
  });

  it('matches PILLAR_SPECS 1★/2★/3★ rewards and assigns dedicated pillar illustrations', () => {
    for (const pillar of PILLAR_SPECS) {
      const guide = FM_GUIDE_CATALOG[`pillar-${pillar.key}`];
      const serialized = JSON.stringify(guide);
      for (const star of [1, 2, 3] as const) {
        const expectedLabel = formatGuideReward(pillar.rewards[star]);
        expect(serialized, `${guide.id} missing ${star}★ reward ${expectedLabel}`).toContain(expectedLabel);
      }
    }
    expect(FM_GUIDE_CATALOG['pillar-fal'].illustration).toBe('pillar-fal');
    expect(FM_GUIDE_CATALOG['pillar-turn'].illustration).toBe('pillar-turn');
  });
});
