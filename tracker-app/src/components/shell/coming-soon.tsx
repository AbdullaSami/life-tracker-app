import type { ReactNode } from 'react';
import { Empty, Panel, Screen, ScreenHeader } from '@/components/ui';

/** Placeholder for screens built in later phases. `title` is omitted on pushed screens (the header shows it). */
export function ComingSoon({ title, kicker, phase, what, children }: { title?: string; kicker?: string; phase: number; what: string; children?: ReactNode }) {
  return (
    <Screen>
      {title ? <ScreenHeader kicker={kicker} title={title} /> : null}
      {children}
      <Panel>
        <Empty>{`${what}\nBuilt in phase ${phase}.`}</Empty>
      </Panel>
    </Screen>
  );
}
