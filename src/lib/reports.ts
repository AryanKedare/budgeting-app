import { supabase } from '@/lib/supabase';
import type { SendReportResult } from '../../supabase/functions/send-report/report.ts';

export type ReportAbout = { kind: 'own' } | { kind: 'household'; household: string } | { kind: 'app' };

/**
 * Makes a month's overview and emails it as a PDF, always to the address of your own account. The keys for the text
 * model and the email stay on the server, in the `send-report` function. `month` is the first day of it.
 */
export async function sendReport(about: ReportAbout, month: string) {
  const { data, error } = await supabase.functions.invoke<SendReportResult>('send-report', {
    body: { about: about.kind, month, household: about.kind === 'household' ? about.household : undefined },
  });
  if (error || !data) throw new Error('report_unavailable');
  if ('error' in data) throw new Error(data.error);
  return data;
}
