import { mainSections } from '@/components/sidebar';
import { PageWithTabBar } from '@/components/tab-bar';

export function MainTabs() {
  return <PageWithTabBar name="Main" sections={mainSections} />;
}
