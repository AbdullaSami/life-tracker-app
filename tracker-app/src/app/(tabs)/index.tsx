import { useUser } from '@clerk/expo';
import { formatLongDay, greeting, todayIn } from '@life/domain';
import { ComingSoon } from '@/components/shell/coming-soon';

export default function HomeScreen() {
  const { user } = useUser();
  const name = user?.firstName ? `, ${user.firstName}` : '';
  return (
    <ComingSoon
      kicker={formatLongDay(todayIn())}
      title={`${greeting(new Date().getHours())}${name}`}
      phase={4}
      what="Safe to spend today, the month strip, bank messages to review, today, money this month, tasks and learning."
    />
  );
}
