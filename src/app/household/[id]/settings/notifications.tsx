import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';

import { AlertPicker } from '@/components/alert-picker';
import { NoHousehold } from '@/components/no-household';
import { PushCard } from '@/components/push-card';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Columns, ErrorText, Line, Loading, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-action';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { cityOf, readAlert, showAlert } from '@/lib/alerts';
import { getAlerts, setOwnAlerts, updateHousehold, type Alerts, type OwnAlerts } from '@/lib/households';
import { useSession } from '@/lib/session';

export default function NotificationSettings() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const household = useSession().households?.find((h) => h.id === id);
  const wide = useWide();
  const { data, error, reload } = useLoader(useCallback(() => getAlerts(id), [id]));
  if (!household) return <NoHousehold reload={reload} />;

  return (
    <Screen onRefresh={reload} narrow={!wide}>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data ? (
        <Columns
          main={
            <AlertForm
              // Starts again from what was saved.
              key={JSON.stringify(data.own)}
              title="For you"
              start={data.own}
              everyone={data.everyone}
              bills={household.kind === 'home'}
              timezone={household.timezone}
              save={async (alerts) => {
                await setOwnAlerts(id, alerts);
                await reload();
              }}
            />
          }
          side={
            <>
              <PushCard />
              {household.role === 'admin' ? (
                <AlertForm
                  key={JSON.stringify(data.everyone)}
                  title={`For everyone in ${household.name}`}
                  hint="Counts for people who have not chosen their own."
                  start={data.everyone}
                  bills={household.kind === 'home'}
                  timezone={household.timezone}
                  save={async (alerts) => {
                    // Without "same as everyone" on offer, neither can be null.
                    await updateHousehold(id, alerts as Alerts);
                    await reload();
                  }}
                />
              ) : (
                <Card title={`For everyone in ${household.name}`}>
                  <Line label="Grocery list" value={showAlert(data.everyone.list_alert)} />
                  {household.kind === 'home' ? <Line label="Bills due" value={showAlert(data.everyone.bill_alert)} /> : null}
                  <ThemedText type="small" themeColor="textSecondary">
                    {`An admin sets this. Times follow the clock in ${cityOf(household.timezone)}.`}
                  </ThemedText>
                </Card>
              )}
            </>
          }
        />
      ) : null}
    </Screen>
  );
}

type FormProps = {
  title: string;
  hint?: string;
  start: OwnAlerts;
  /** Offers "same as everyone". */
  everyone?: Alerts;
  /** Trips have no recurring bills to hear about. */
  bills: boolean;
  timezone: string;
  save: (alerts: OwnAlerts) => Promise<void>;
};

function AlertForm({ title, hint, start, everyone, bills, timezone, save }: FormProps) {
  const [list, setList] = useState(start.list_alert);
  const [bill, setBill] = useState(start.bill_alert);
  const { run, busy, error } = useAction();
  const ready = { list_alert: list && readAlert(list), bill_alert: bill && readAlert(bill) };
  const unfinished = (list !== null && !ready.list_alert) || (bill !== null && !ready.bill_alert);
  const changed = ready.list_alert !== start.list_alert || ready.bill_alert !== start.bill_alert;

  return (
    <Card title={title}>
      {hint ? (
        <ThemedText type="small" themeColor="textSecondary">
          {hint}
        </ThemedText>
      ) : null}
      <AlertPicker
        label="Grocery list"
        about="list"
        value={list}
        onChange={setList}
        everyone={everyone?.list_alert}
        timezone={timezone}
      />
      {bills ? (
        <AlertPicker
          label="Bills due"
          about="bill"
          value={bill}
          onChange={setBill}
          everyone={everyone?.bill_alert}
          timezone={timezone}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button label="Save changes" busy={busy} disabled={!changed || unfinished} onPress={() => run(() => save(ready))} />
    </Card>
  );
}
