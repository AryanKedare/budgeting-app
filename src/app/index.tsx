import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { Button, Card, Empty, ErrorText, IconTile, Loading, Row, Screen } from '@/components/ui';
import type { HouseholdWithRole } from '@/lib/households';
import { useSession } from '@/lib/session';
import { showStage, sortSpaces } from '@/lib/trips';

export default function Households() {
  const { households, householdsError, reloadHouseholds } = useSession();
  const { homes, trips, past } = sortSpaces(households ?? []);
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
      <Spaces title="Your households" spaces={homes} />
      <Spaces title="Trips" spaces={trips} />
      <Spaces title="Past trips" spaces={past} />
      <Button
        kind={households?.length ? 'secondary' : 'primary'}
        icon="add"
        label="Create a household"
        onPress={() => router.push('/household/new')}
      />
      <Button kind="secondary" icon="travel" label="Plan a trip" onPress={() => router.push('/household/new-trip')} />
      <Button kind="secondary" icon="join" label="Join with a code" onPress={() => router.push('/household/join')} />
    </Screen>
  );
}

function Spaces({ title, spaces }: { title: string; spaces: HouseholdWithRole[] }) {
  if (spaces.length === 0) return null;
  return (
    <Card title={title} list>
      {spaces.map((s) => (
        <Row
          key={s.id}
          href={`/household/${s.id}`}
          leading={<IconTile name={s.kind === 'trip' ? 'travel' : 'home'} />}
          title={s.name}
          subtitle={[showStage(s), s.currency, s.role === 'admin' && 'Admin'].filter(Boolean).join(' · ')}
        />
      ))}
    </Card>
  );
}
