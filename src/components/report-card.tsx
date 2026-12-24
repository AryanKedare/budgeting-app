import { useState } from 'react';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ChipRow, ErrorText } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { addMonths, localDate, showMonth } from '@/lib/dates';
import { sendReport, type ReportAbout } from '@/lib/reports';
import { useSession } from '@/lib/session';

const words = {
  own: 'What you spent, how it changed and how your budgets are doing, with a short text written by AI.',
  household: 'What was spent together, on what and by whom, with a short text written by AI.',
  app: 'How much the app is used and how that changed, with a short text written by AI.',
};
const privacy = {
  own: 'The AI, at Groq, gets totals, categories and budgets. It does not get your name, titles of expenses, shops or accounts.',
  household: 'The AI, at Groq, gets totals and categories. It does not get anybody’s name, titles of expenses, shops or accounts.',
  app: 'The AI, at Groq, gets only these counts, nothing about anybody in particular.',
};

type ReportCardProps = { about: ReportAbout; /** The month the page is about. Without it, you can choose between this and the last. */ month?: string };

/** Sends a month's overview as a PDF to your own email address. */
export function ReportCard({ about, month: fixed }: ReportCardProps) {
  const { session } = useSession();
  const now = addMonths(localDate(), 0);
  const [chosen, setChosen] = useState(now);
  const month = fixed ?? chosen;
  const [sent, setSent] = useState<{ to: string; month: string; insights: boolean }>();
  const { run, busy, error } = useAction();
  const send = () =>
    run(async () => {
      setSent(undefined);
      const { sent_to, insights } = await sendReport(about, month);
      setSent({ to: sent_to, month, insights });
    });
  return (
    <Card title="Monthly overview">
      <ThemedText>{`${words[about.kind]} You get it as a PDF at ${session?.user.email ?? 'your email address'}.`}</ThemedText>
      {fixed ? null : (
        <ChipRow label="Month">
          {[now, addMonths(now, -1)].map((m) => (
            <Chip key={m} label={showMonth(m)} selected={m === month} disabled={busy} onPress={() => setChosen(m)} />
          ))}
        </ChipRow>
      )}
      <ErrorText>{error}</ErrorText>
      {sent ? (
        <ThemedText aria-live="polite">
          {`The overview of ${showMonth(sent.month)} is on its way to ${sent.to}.${sent.insights ? '' : ' The AI was not available, so it only has the numbers.'}`}
        </ThemedText>
      ) : null}
      <ThemedText type="small" themeColor="textSecondary">
        {privacy[about.kind]}
      </ThemedText>
      <Button kind="secondary" label={`Email me ${showMonth(month)}`} onPress={send} busy={busy} />
    </Card>
  );
}
