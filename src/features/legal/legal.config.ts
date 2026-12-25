import type roLegal from '@/i18n/locales/ro/legal.json';

export type LegalDocument = 'terms' | 'privacy';

type SectionIds = {
  [Document in LegalDocument]: readonly (keyof (typeof roLegal)[Document]['sections'])[];
};

export const LEGAL_SECTIONS = {
  terms: [
    'about',
    'services',
    'account',
    'listings',
    'smartCheck',
    'propertyFizic',
    'prices',
    'fairUse',
    'liability',
    'closing',
    'changes',
    'complaints',
  ],
  privacy: [
    'controller',
    'data',
    'noAccount',
    'recipients',
    'retention',
    'rights',
    'cookies',
    'security',
    'minors',
    'changes',
  ],
} as const satisfies SectionIds;

export type LegalBlock = {
  heading?: string;
  text?: string;
  items?: string[];
  table?: { head: string[]; rows: string[][] };
};

export type LegalSection = {
  id: string;
  title: string;
  blocks: LegalBlock[];
};
