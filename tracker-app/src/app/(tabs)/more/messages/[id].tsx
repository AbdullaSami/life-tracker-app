import { useEffect, useRef } from 'react';
import { Linking, View } from 'react-native';
import { Alert } from '@/lib/dialogs';
import { router, useLocalSearchParams } from 'expo-router';
import { messageSentFrom, replyMailto, shortWhen, type ContactMessage } from '@life/domain';
import { Badge, Button, Empty, ListRow, LogoChip, Panel, Row, Screen, Stack, Text, initials } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { useConvertMessage, useMessage, useSetMessageStatus } from '@/lib/messages';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

export default function MessageScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const message = useMessage(id);
  if (!message.data) {
    if (message.isError && !message.isFetching) return <Screen><Panel><Empty>This message was deleted.</Empty></Panel></Screen>;
    return <QueryState error={message.error} onRetry={() => message.refetch()} />;
  }
  return <Detail message={message.data} />;
}

/** One message: who sent it and what they need. Opening it marks it as read. */
function Detail({ message: m }: { message: ContactMessage }) {
  const setStatus = useSetMessageStatus();
  const convert = useConvertMessage();
  const marked = useRef(false);

  useEffect(() => {
    if (m.status === 'new' && !marked.current) {
      marked.current = true;
      setStatus.mutate({ id: m.id, status: 'read' });
    }
  }, [m.id, m.status, setStatus]);

  const when = shortWhen(m.createdAt, tz);
  const spam = m.status === 'spam';
  const busy = setStatus.isPending || convert.isPending;
  const onError = (title: string) => (e: Error) => Alert.alert(title, e.message);
  const facts = [
    { label: 'Project type', value: m.projectType },
    { label: 'Budget', value: m.budget },
    { label: 'Company', value: m.company },
    { label: 'Sent from', value: messageSentFrom(m) },
  ].filter((f): f is { label: string; value: string } => !!f.value);

  async function reply() {
    const url = replyMailto(m);
    if (!(await Linking.canOpenURL(url))) return Alert.alert('No mail app', `Write to ${m.email} from your mail app.`);
    await Linking.openURL(url);
    if (m.status !== 'replied') setStatus.mutate({ id: m.id, status: 'replied' });
  }

  function askConvert() {
    const first = m.name.split(/\s+/)[0];
    Alert.alert(
      'Turn into a project?',
      `Adds the freelance project “${m.projectType ?? `Project for ${m.name}`}” with a first task “Reply to ${first}”, due today.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Turn into project',
          onPress: () =>
            convert.mutate(
              { id: m.id },
              {
                onSuccess: ({ project }) => Alert.alert('Project added', `${project.name} is in Tasks with its first task.`),
                onError: onError('Could not turn it into a project'),
              },
            ),
        },
      ],
    );
  }

  function toggleSpam() {
    const status = spam ? 'read' : 'spam';
    setStatus.mutate({ id: m.id, status }, { onSuccess: () => !spam && router.back(), onError: onError('Could not save') });
  }

  return (
    <Screen>
      <Row style={{ alignItems: 'flex-start' }}>
        <LogoChip large label={initials(m.name)} tone={m.status === 'new' ? 'nile' : 'neutral'} />
        <Stack gap={2} style={{ flex: 1 }}>
          <Text variant="section" accessibilityRole="header">
            {m.name}
          </Text>
          <Text variant="label" tone="muted" selectable>
            {`${m.email} · ${/^\d/.test(when) ? `today ${when}` : when}`}
          </Text>
        </Stack>
      </Row>

      {m.projectId || m.status === 'replied' || spam ? (
        <Row gap={8}>
          {m.projectId ? <Badge tone="nile">Project</Badge> : null}
          {m.status === 'replied' ? <Badge tone="lapis">Replied</Badge> : null}
          {spam ? <Badge tone="coral">Spam</Badge> : null}
        </Row>
      ) : null}

      {facts.length ? (
        <Panel list>
          {facts.map((f) => (
            <ListRow key={f.label} label={f.label} value={f.value} />
          ))}
        </Panel>
      ) : null}

      <Panel>
        <Text selectable>{m.body}</Text>
      </Panel>

      <View style={{ gap: 8 }}>
        {!spam ? (
          <Button variant="primary" block icon="mail" onPress={reply} disabled={busy}>
            Reply by email
          </Button>
        ) : null}
        {!spam && !m.projectId ? (
          <Button block icon="folder" onPress={askConvert} disabled={busy}>
            Turn into a project
          </Button>
        ) : null}
        <Button variant={spam ? 'default' : 'danger'} block onPress={toggleSpam} disabled={busy}>
          {spam ? 'Not spam' : 'Mark as spam'}
        </Button>
      </View>
    </Screen>
  );
}
