import english from '../../../src/i18n/locales/en/smartCheck.json' with { type: 'json' };
import romanian from '../../../src/i18n/locales/ro/smartCheck.json' with { type: 'json' };
import type { ReportLocale } from './report-data.ts';

const translations = { en: english.report, ro: romanian.report };

export function reportSiteCopy(locale: ReportLocale) {
  return translations[locale];
}

export function interpolate(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/{{(\w+)}}/g, (token, key: string) => values[key] ?? token);
}
