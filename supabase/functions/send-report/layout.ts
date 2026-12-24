import type { Insights } from './insights.ts';
import { bytes, change, isZero, minus, money, monthBefore, monthName, shortMonth, type AppReport, type CurrencyReport, type MoneyReport } from './numbers.ts';
import { page, Pdf, widthOf, wrap } from './pdf.ts';

const ink = '#12191D';
const quiet = '#4F5B63';
const accent = '#0B5C7A';
const soft = '#D5E9F1';
const pale = '#F1F7F9';
const danger = '#B3261E';
const left = page.margin;
const right = page.width - page.margin;
const width = right - left;
const bottom = page.height - 56;

type Head = { title: string; date: string; about: string; /** The month is not over yet. */ soFar: boolean };

/** Writes from top to bottom, and starts a new page when something does not fit. */
class Sheet {
  pdf = new Pdf();
  y = 0;

  constructor({ title, date, about, soFar }: Head) {
    this.pdf.addPage();
    this.pdf.box(0, 0, page.width, 104, accent);
    this.pdf.text(left, 42, 'Household', { size: 12, bold: true, color: '#DDF2F8' });
    this.pdf.text(left, 72, title, { size: 24, bold: true, color: '#FFFFFF', fit: width - 170 });
    this.pdf.text(right, 72, `${monthName(date)}${soFar ? ', so far' : ''}`, { size: 12, color: '#FFFFFF', right: true });
    this.pdf.text(left, 91, about, { size: 10, color: '#DDF2F8', fit: width });
    this.y = 128;
  }

  room(height: number) {
    if (this.y + height <= bottom) return;
    this.pdf.addPage();
    this.y = page.margin;
  }

  heading(words: string, next = 40) {
    this.room(34 + next);
    this.y += 22;
    this.pdf.text(left, this.y, words, { size: 14, bold: true });
    this.y += 12;
  }

  paragraph(words: string, { color = ink, size = 11, indent = 0 } = {}) {
    for (const line of wrap(words, width - indent, { size })) {
      this.room(size + 5);
      this.y += size + 1;
      this.pdf.text(left + indent, this.y, line, { size, color });
      this.y += 4;
    }
  }

  /** The one number the page is about. */
  figure(label: string, value: string, note: string) {
    this.room(70);
    this.pdf.text(left, this.y + 10, label, { color: quiet });
    this.pdf.text(left, this.y + 42, value, { size: 28, bold: true, fit: width });
    this.pdf.text(left, this.y + 60, note, { color: quiet, fit: width });
    this.y += 70;
  }

  line(label: string, value: string, { strong = false, color = ink } = {}) {
    this.room(20);
    this.y += 14;
    this.pdf.text(left, this.y, label, { bold: strong, fit: width - 190 });
    this.pdf.text(right, this.y, value, { bold: strong, color, right: true });
    this.y += 6;
  }

  bar(label: string, value: string, note: string, part: number, color = accent) {
    this.room(38);
    this.y += 14;
    this.pdf.text(left, this.y, label, { fit: width - 190 });
    this.pdf.text(right, this.y, value, { bold: true, right: true });
    this.pdf.box(left, this.y + 5, width, 5, pale);
    if (part > 0) this.pdf.box(left, this.y + 5, Math.max(2, Math.min(1, part) * width), 5, color);
    this.pdf.text(left, this.y + 20, note, { size: 9, color: quiet, fit: width });
    this.y += 24;
  }

  /** One column for each month, the last one in the strong colour. */
  columns(months: { month: string; value: number; label: string }[]) {
    const tall = 80;
    this.room(tall + 36);
    const most = Math.max(...months.map((m) => m.value), 1);
    const step = width / months.length;
    const thick = Math.min(56, step - 16);
    months.forEach((m, i) => {
      const middle = left + step * i + step / 2;
      const height = m.value > 0 ? Math.max(2, (m.value / most) * tall) : 0;
      const base = this.y + 16 + tall;
      this.pdf.box(middle - thick / 2, base - height, thick, height, i === months.length - 1 ? accent : '#8FC3D8');
      this.center(middle, base - height - 5, m.label, step - 4);
      this.center(middle, base + 13, shortMonth(m.month), step - 4, quiet);
    });
    this.y += tall + 34;
  }

  private center(x: number, y: number, words: string, fit: number, color = ink) {
    const size = 8.5;
    this.pdf.text(x - Math.min(fit, widthOf(words, { size })) / 2, y, words, { size, color, fit });
  }

  insights({ summary, points }: Insights) {
    const inner = width - 32;
    const lines = [
      ...wrap(summary, inner, { size: 11 }).map((words) => ({ words, bullet: false, gap: 0 })),
      ...points.flatMap((p) => wrap(p, inner - 12, { size: 11 }).map((words, i) => ({ words, bullet: i === 0, gap: i === 0 ? 4 : 0, indent: 12 }))),
    ].map((l) => ({ indent: 0, ...l }));
    const height = 62 + lines.reduce((sum, l) => sum + 15 + l.gap, 0);
    this.room(height);
    this.pdf.box(left, this.y, width, height - 6, soft);
    let y = this.y + 24;
    this.pdf.text(left + 16, y, 'What stands out', { size: 13, bold: true, color: '#083F54' });
    y += 4;
    for (const { words, bullet, gap, indent } of lines) {
      y += 15 + gap;
      if (bullet) this.pdf.text(left + 16, y, '•');
      this.pdf.text(left + 16 + indent, y, words);
    }
    this.pdf.text(left + 16, y + 18, 'Written by AI from the numbers in this overview. If they differ, the numbers are right.', { size: 8.5, color: quiet });
    this.y += height;
  }
}

function currencyPart(sheet: Sheet, c: CurrencyReport, { date, soFar }: Head, insights: Insights | null) {
  const show = (amount: string) => money(amount, c.currency);
  const since = monthBefore(date);
  const hadBefore = !isZero(c.before);
  sheet.figure(
    `Spent ${soFar ? 'so far ' : ''}in ${monthName(date)}`,
    show(c.total),
    `${c.count === 1 ? '1 expense' : `${c.count} expenses`}${hadBefore ? ` · ${change(c.total, c.before, c.currency, since)}` : ''}`,
  );
  if (insights) sheet.insights(insights);

  if (c.received || c.aside) {
    sheet.heading('Where your money went');
    sheet.line('Received', show(c.received ?? '0'));
    sheet.line('Spent', show(c.total));
    sheet.line('Savings and other parts', show(c.aside ?? '0'));
    const rest = minus(minus(c.received ?? '0', c.total), c.aside ?? '0');
    sheet.line(rest.startsWith('-') ? 'More went out than came in' : 'Left over', show(rest.replace('-', '')), { strong: true, color: rest.startsWith('-') ? danger : ink });
  }
  const spentOn = c.categories.filter((x) => !isZero(x.amount));
  if (spentOn.length > 0) {
    sheet.heading('What it was spent on');
    for (const x of spentOn) {
      const note = !hadBefore ? '' : isZero(x.before) ? `Nothing in ${monthName(since)}` : `${change(x.amount, x.before, c.currency, since)}`;
      sheet.bar(x.name, show(x.amount), note.charAt(0).toUpperCase() + note.slice(1), Number(x.amount) / Number(c.total));
    }
  }
  if (c.budgets.length > 0) {
    sheet.heading('Budgets');
    for (const b of c.budgets) {
      const rest = minus(b.amount, b.spent);
      const over = rest.startsWith('-');
      sheet.bar(b.name, `${show(rest.replace('-', ''))} ${over ? 'over' : 'left'}`, `${show(b.spent)} of ${show(b.amount)}`, Number(b.spent) / Number(b.amount), over ? danger : accent);
    }
  }
  if (c.people.length > 0) {
    sheet.heading('Who paid');
    for (const p of c.people) sheet.line(p.name, `paid ${show(p.paid)} · share ${show(p.share)}`);
    sheet.paragraph('Payments between people to settle up are not in here. Who owes what now is under Settle up in the app.', { size: 9, color: quiet });
  }
  if (c.months.length > 1) {
    sheet.heading('Month by month', 116);
    sheet.columns(c.months.map((m) => ({ month: m.month, value: Number(m.amount), label: money(m.amount, c.currency).slice(4) })));
    sheet.paragraph(`In ${c.currency}. Months without expenses are left out.`, { size: 9, color: quiet });
  }
}

export function moneyPdf(report: MoneyReport, head: Head, insights: Insights | null): Uint8Array<ArrayBuffer> {
  const sheet = new Sheet(head);
  report.currencies.forEach((c, i) => {
    if (i > 0) sheet.heading(`In ${c.currency}`, 90);
    currencyPart(sheet, c, head, i === 0 ? insights : null);
  });
  if (report.currencies.length > 1) {
    sheet.y += 10;
    sheet.paragraph('Each currency is kept apart, because exchange rates would make the amounts inexact.', { size: 9, color: quiet });
  }
  return finish(sheet, head);
}

export function appPdf(report: AppReport, head: Head, insights: Insights | null): Uint8Array<ArrayBuffer> {
  const sheet = new Sheet(head);
  sheet.figure('People with an account now', String(report.people), `${report.active} used the app in the last 30 days`);
  if (insights) sheet.insights(insights);
  const [before, now] = report.months.slice(-2);
  sheet.heading(`In ${monthName(now.month)}${head.soFar ? ', so far' : ''}`);
  const row = (label: string, key: 'joined' | 'groups' | 'shared' | 'own') =>
    sheet.line(label, `${now[key]}  (${before[key]} in ${monthName(before.month)})`);
  row('People who joined', 'joined');
  row('Households and trips created', 'groups');
  row('Shared expenses added', 'shared');
  row('Own expenses added', 'own');
  sheet.heading('People who joined, month by month', 116);
  sheet.columns(report.months.map((m) => ({ month: m.month, value: m.joined, label: String(m.joined) })));
  sheet.heading('Expenses added, month by month', 116);
  sheet.columns(report.months.map((m) => ({ month: m.month, value: m.shared + m.own, label: String(m.shared + m.own) })));
  sheet.heading('Now');
  sheet.line('Households', String(report.households));
  sheet.line('Trips', String(report.trips));
  sheet.line('Accounts with an unconfirmed email address', String(report.unconfirmed));
  sheet.heading('Storage in Supabase');
  sheet.bar('Database', bytes(report.database_bytes), 'The free plan includes 500 MB', report.database_bytes / 500_000_000);
  sheet.bar(`Bills (${report.files})`, bytes(report.file_bytes), 'The free plan includes 1 GB', report.file_bytes / 1_000_000_000);
  return finish(sheet, head);
}

const finish = (sheet: Sheet, { title, date }: Head) =>
  sheet.pdf.save(`${title}, ${monthName(date)}`, (number, count) => `${title} · ${monthName(date)} · ${number} of ${count}`);
