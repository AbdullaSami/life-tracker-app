import { useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { Stack as RouterStack } from 'expo-router';
import { messageSubject, shortWhen, type MessageView } from '@life/domain';
import { Badge, Empty, Input, MessageRow, Panel, Screen, Segmented, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useMessageCounts, useMessages } from '@/lib/messages';
import { messagePath } from '@/lib/paths';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const empty: Record<MessageView, string> = {
  inbox: 'No messages yet.\nThey arrive here from the contact form on your portfolio.',
  projects: 'No messages turned into projects yet.',
  spam: 'No spam. Messages with a filled hidden field or many links land here.',
};

/** Portfolio contact-form messages, newest first. New ones have a bold name and a nile time. */
export default function MessagesScreen() {
  const [view, setView] = useState<MessageView>('inbox');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.trim()), 300);
    return () => clearTimeout(t);
  }, [typed]);

  const list = useMessages(view, q);
  const counts = useMessageCounts();
  const fresh = counts.data?.new ?? 0;
  const spam = counts.data?.spamThisMonth ?? 0;
  const refresh = () => void Promise.all([list.refetch(), counts.refetch()]);

  return (
    <Screen refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={refresh} />}>
      <RouterStack.Screen options={{ headerRight: () => (fresh ? <Badge tone="nile">{`${fresh} new`}</Badge> : null) }} />

      <Input
        placeholder="Search messages"
        accessibilityLabel="Search messages"
        value={typed}
        onChangeText={setTyped}
        returnKeyType="search"
        clearButtonMode="while-editing"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'inbox', label: 'Inbox' },
          { value: 'projects', label: 'Projects' },
          { value: 'spam', label: 'Spam' },
        ]}
      />

      {!list.data ? (
        <QueryState error={list.error} onRetry={() => list.refetch()} />
      ) : list.data.length === 0 ? (
        <Panel>
          <Empty>{q ? `Nothing matches “${q}”.` : empty[view]}</Empty>
        </Panel>
      ) : (
        <Panel list>
          {list.data.map((m) => (
            <MessageRow
              key={m.id}
              href={{ pathname: messagePath, params: { id: m.id } }}
              name={m.name}
              time={shortWhen(m.createdAt, tz)}
              subject={messageSubject(m)}
              preview={m.body}
              unread={m.status === 'new'}
            />
          ))}
        </Panel>
      )}

      <View style={{ paddingHorizontal: 4 }}>
        <Text variant="label" tone="muted">
          {`From the contact form on your portfolio.${spam ? ` ${spam} spam ${spam === 1 ? 'message was' : 'messages were'} filtered this month.` : ''}`}
        </Text>
      </View>
    </Screen>
  );
}
