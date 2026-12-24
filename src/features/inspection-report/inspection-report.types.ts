import type { z } from 'zod';
import type { inspectionReportSchema } from './inspection-report.schemas';

export type InspectionReport = z.infer<typeof inspectionReportSchema>;

export type ReportCategory = InspectionReport['categories'][number];

export type ReportQuestion = ReportCategory['questions'][number];

export type ReportPhoto = ReportQuestion['photos'][number];

export type ReportConsent = NonNullable<InspectionReport['consent']>;
