import { describe, expect, it } from 'vitest';
import { wizardPanelVariants } from './wizard-panel';

describe('wizardPanelVariants', () => {
  it('draws the card only from 821px, with the padding of each product', () => {
    expect(wizardPanelVariants({ tone: 'physical' })).toBe(
      'w820:border w820:border-card w820:bg-card w820:shadow-card-soft w820:rounded-photo w820:p-6',
    );
    expect(wizardPanelVariants({ tone: 'smartcheck' })).toBe(
      'w820:border w820:border-card w820:bg-card w820:shadow-card-soft w820:rounded-lg w820:p-7',
    );
  });

  it('leaves the padding to the content when flush', () => {
    expect(wizardPanelVariants({ tone: 'physical', padding: 'flush' })).toBe(
      'w820:border w820:border-card w820:bg-card w820:shadow-card-soft w820:rounded-photo w820:overflow-hidden',
    );
  });
});
