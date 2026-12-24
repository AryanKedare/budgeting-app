import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { Button, Card, Empty, ErrorText, IconTile, Loading, Row, Screen } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function Households() {
  const { households, householdsError, reloadHouseholds } = useSession();
  useFocusEffect(
    useCallback(() => {
      void reloadHouseholds();
    }, [reloadHouseholds]),
  );

  return (
    <Screen onRefresh={reloadHouseholds}>
      <Card list>
        <Row
          href="/money"
          leading={<IconTile name="money" />}
          title="Your money"
          subtitle="Your own expenses, budget and monthly report. Only you see this."
        />
      </Card>
      <ErrorText>{householdsError}</ErrorText>
      {!households && !householdsError ? <Loading /> : null}
      {households?.length === 0 ? (
        <Empty icon="home" title="Start with your home">
          Create a household, or join one with a code from someone you live with.
        </Empty>
      ) : null}
      {households && households.length > 0 ? (
        <Card title="Your households" list>
          {households.map((h) => (
            <Row
              key={h.id}
              href={`/household/${h.id}`}
              leading={<IconTile name="home" />}
              title={h.name}
              subtitle={`${h.currency}${h.role === 'admin' ? ' · You are an admin' : ''}`}
            />
          ))}
        </Card>
      ) : null}
      <Button
        kind={households?.length ? 'secondary' : 'primary'}
        icon="add"
        label="Create a household"
        onPress={() => router.push('/household/new')}
      />
      <Button kind="secondary" icon="join" label="Join with a code" onPress={() => router.push('/household/join')} />
    </Screen>
  );
}
