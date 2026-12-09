import { Badge, ListRow, Panel, Screen, ScreenHeader } from '@/components/ui';
import { useMessageCounts } from '@/lib/messages';
import { useReviewInbox } from '@/lib/review';

export default function MoreScreen() {
  const review = useReviewInbox();
  const waiting = review.data?.length ?? 0;
  const fresh = useMessageCounts().data?.new ?? 0;
  return (
    <Screen>
      <ScreenHeader title="More" />
      <Panel list>
        <ListRow icon="mail" label="Messages" href="/more/messages" value={fresh ? <Badge tone="nile" accessibilityLabel={`${fresh} new`}>{`${fresh} new`}</Badge> : undefined} />
        <ListRow icon="inbox" label="Review inbox" href="/more/review-inbox" value={waiting ? <Badge tone="brass" accessibilityLabel={`${waiting} waiting`}>{String(waiting)}</Badge> : undefined} />
        <ListRow icon="repeat" label="Subscriptions and bills" href="/more/subscriptions" />
      </Panel>
      <Panel list>
        <ListRow icon="calendar" label="Work days" href="/more/work-days" />
        <ListRow icon="bell" label="Reminders" href="/more/reminders" />
      </Panel>
      <Panel list>
        <ListRow icon="settings" label="Settings" href="/more/settings" />
        {__DEV__ ? <ListRow icon="folder" label="Design system" value="Development only" href="/more/design" /> : null}
      </Panel>
    </Screen>
  );
}
