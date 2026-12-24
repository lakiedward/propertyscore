export type ReportPdfRequest = {
  reportId: string;
  locale: 'ro' | 'en';
  token?: string;
};

export type ReportPdfResponse =
  { status: 'ready'; downloadPath: string } | { status: 'pending' } | { status: 'unavailable' };

export type InspectionFileLinksResponse = {
  links: { path: string; signedPath: string }[];
};

export type EdgeFunctionError = {
  error: string;
};
