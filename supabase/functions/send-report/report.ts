import { describe, type Insights } from './insights.ts';
import { appPdf, moneyPdf } from './layout.ts';
import { appFacts, money, moneyFacts, monthName, type AppReport, type MoneyReport } from './numbers.ts';

export type ReportKind = 'own' | 'household' | 'app';
/** `insights` is false when the numbers were sent without a text about them. */
export type SendReportResult = { sent_to: string; insights: boolean } | { error: string };

type Setup = {
  aiKey?: string;
  aiModel?: string;
  mailKey?: string;
  /** Such as "Household <overview@example.com>", at a domain that Resend may send from. */
  mailFrom?: string;
  /** Calls a function in the database as the person who asks. Throws its error code. */
  ask: (name: string, params: Record<string, unknown>) => Promise<unknown>;
  /** "2026-12-24". */
  today?: string;
  fetch?: typeof fetch;
  wait?: (seconds: number) => Promise<unknown>;
};

export async function sendReport(body: unknown, setup: Setup): Promise<SendReportResult> {
  const { about, household, month } = (body ?? {}) as { about?: unknown; household?: unknown; month?: unknown };
  if (typeof month !== 'string' || !/^(19|20|21)\d\d-(0[1-9]|1[0-2])-01$/.test(month) || !['own', 'household', 'app'].includes(about as string)) {
    return { error: 'report_failed' };
  }
  if (!setup.mailKey || !setup.mailFrom) return { error: 'report_not_set_up' };
  const kind = about as ReportKind;

  try {
    const to = (await setup.ask('start_report', { about, target_household: kind === 'household' ? household : null })) as { email: string | null; name: string };
    if (!to?.email) return { error: 'report_failed' };
    const made = kind === 'app' ? await makeApp(month, setup) : await makeMoney(kind, household, month, setup);
    if (!made) return { error: 'report_empty' };
    const { title, pdf, insights, figure } = made;

    const response = await (setup.fetch ?? fetch)('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${setup.mailKey}`, 'content-type': 'application/json' },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify({
        from: setup.mailFrom,
        to: [to.email],
        subject: `${title}: ${monthName(month)}`.replace(/\s+/g, ' '),
        ...letter(to.name, title, month, figure, insights),
        attachments: [{ filename: `household-${month.slice(0, 7)}.pdf`, content: base64(pdf) }],
      }),
    });
    if (!response.ok) {
      console.error('Resend answered', response.status);
      return { error: 'report_not_sent' };
    }
    return { sent_to: to.email, insights: Boolean(insights) };
  } catch (e) {
    const code = (e as Error).message;
    // Codes from the database say what is wrong in a way the app can show. Anything else stays here.
    if (/^(not_signed_in|not_allowed|not_app_admin|report_limit)$/.test(code)) return { error: code };
    console.error('Sending an overview failed:', (e as Error).name);
    return { error: 'report_failed' };
  }
}

const isNow = (month: string, { today = new Date().toISOString() }: Setup) => month.slice(0, 7) === today.slice(0, 7);

type Made = { title: string; pdf: Uint8Array; insights: Insights | null; /** The main number, as a sentence. */ figure: string };

async function makeMoney(kind: 'own' | 'household', household: unknown, month: string, setup: Setup): Promise<Made | null> {
  const report = (kind === 'own'
    ? await setup.ask('my_report', { any_day: month })
    : await setup.ask('household_report', { target_household: household, any_day: month })) as MoneyReport | null;
  if (!report || report.currencies.length === 0) return null;
  const soFar = isNow(month, setup);
  const insights = await describe(moneyFacts(report, month, soFar), setup);
  const title = report.name ?? 'Your money';
  const about = kind === 'own' ? 'Your own expenses, and your part of shared ones. Only you get this.' : 'Everything recorded in this household or trip.';
  const totals = report.currencies.map((c) => money(c.total, c.currency)).join(' and ');
  return {
    title,
    insights,
    pdf: moneyPdf(report, { title, date: month, about, soFar }, insights),
    figure: kind === 'own' ? `You spent ${totals} ${soFar ? 'so far ' : ''}in ${monthName(month)}.` : `${totals} was spent ${soFar ? 'so far ' : ''}in ${monthName(month)}.`,
  };
}

async function makeApp(month: string, setup: Setup): Promise<Made> {
  const report = (await setup.ask('app_report', { any_day: month })) as AppReport;
  const soFar = isNow(month, setup);
  const insights = await describe(appFacts(report, soFar), setup);
  const title = 'How the app did';
  return {
    title,
    insights,
    pdf: appPdf(report, { title, date: month, about: 'How much Household is used. It does not include what anybody spends.', soFar }, insights),
    figure: `${report.people} people have an account, and ${report.active} used the app in the last 30 days.`,
  };
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function letter(name: string, title: string, month: string, figure: string, insights: Insights | null) {
  const about = 'Written by AI from the numbers in the PDF. If they differ, the numbers are right.';
  const end = 'You get this because you asked for it in Household. Nothing is sent by itself.';
  const points = insights?.points ?? [];
  const text = [
    `Hello ${name},`,
    figure,
    ...(insights ? [insights.summary, points.map((p) => `- ${p}`).join('\n'), about] : []),
    'The whole overview is in the attached PDF.',
    end,
  ].filter(Boolean).join('\n\n');
  const p = (words: string, style = '') => `<p style="margin:0 0 16px;${style}">${escape(words)}</p>`;
  const small = 'font-size:13px;color:#4F5B63';
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#F4F9FB;padding:24px;font:16px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#12191D"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;padding:28px"><h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#0B5C7A">${escape(`${title}: ${monthName(month)}`)}</h1>${p(`Hello ${name},`)}${p(figure, 'font-weight:600')}${
    insights
      ? `${insights.summary ? p(insights.summary) : ''}${points.length > 0 ? `<ul style="margin:0 0 16px;padding-left:20px">${points.map((x) => `<li style="margin-bottom:8px">${escape(x)}</li>`).join('')}</ul>` : ''}${p(about, small)}`
      : ''
  }${p('The whole overview is in the attached PDF.')}${p(end, small)}</div></body></html>`;
  return { text, html };
}

function base64(file: Uint8Array): string {
  let characters = '';
  // In parts, because a function can only take so many arguments.
  for (let i = 0; i < file.length; i += 8192) characters += String.fromCharCode(...file.subarray(i, i + 8192));
  return btoa(characters);
}
