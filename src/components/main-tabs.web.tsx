import { mainSections } from '@/components/sidebar';
import { PageWithTabBar } from '@/components/tab-bar';
import { isAppAdmin } from '@/lib/admin';
import { useSession } from '@/lib/session';

export function MainTabs() {
  return <PageWithTabBar name="Main" sections={mainSections(isAppAdmin(useSession().session))} />;
}
