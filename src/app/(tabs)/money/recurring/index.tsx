import { router } from 'expo-router';

import { RecurringRow } from '@/components/recurring-row';
import { ThemedText } from '@/components/themed-text';
import { Card, Columns, Empty, ErrorText, Loading, Screen } from '@/components/ui';
import { useLoader } from '@/hooks/use-loader';
import { useWide } from '@/hooks/use-wide';
import { getChoices, listOwnRecurring, type OwnRecurring } from '@/lib/personal';

const load = async () => {
  const [items, { categories, parts = [] }] = await Promise.all([listOwnRecurring(), getChoices()]);
  return { items, categories, parts };
};

/** Your salary, insurance, mobile bill, savings: what adds itself when it is due. */
export default function Recurring() {
  const { data, error, reload } = useLoader(load);
  const wide = useWide();
  const add = { label: 'Add recurring', icon: 'add', onPress: () => router.push('/money/add?repeats=1') } as const;

  const list = (title: string, kinds: OwnRecurring['kind'][]) => {
    const items = data?.items.filter((r) => kinds.includes(r.kind)) ?? [];
    return items.length > 0 ? (
      <Card title={title} list>
        {items.map((item) => (
          <RecurringRow key={item.id} item={item} categories={data!.categories} parts={data!.parts} />
        ))}
      </Card>
    ) : null;
  };
  const bills = list('Bills and expenses', ['expense']);
  const rest = (
    <>
      {list('Coming in', ['income'])}
      {list('Savings and other parts', ['part'])}
    </>
  );

  return (
    <Screen onRefresh={reload} narrow={!wide} action={data?.items.length ? add : undefined}>
      <ErrorText>{error}</ErrorText>
      {!data && !error ? <Loading /> : null}
      {data?.items.length === 0 ? (
        <Empty art="piggy" title="Nothing repeats yet" action={add}>
          Add your salary, health insurance or mobile bill once. Each one then adds itself on the day it is due.
        </Empty>
      ) : null}
      {data?.items.length ? (
        <ThemedText themeColor="textSecondary">
          These add themselves on the day they are due. You can still change or delete each one afterwards.
        </ThemedText>
      ) : null}
      {bills ? <Columns main={bills} side={rest} /> : rest}
    </Screen>
  );
}
