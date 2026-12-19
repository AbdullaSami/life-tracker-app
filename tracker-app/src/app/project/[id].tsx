import { useRef, useState, type ComponentRef } from 'react';
import { ScrollView, View } from 'react-native';
import { DateTimePicker } from '@/components/ui/date-picker';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { router, useLocalSearchParams } from 'expo-router';
import { formatMoney, parseAmountToMinor, projectAreaLabel, projectStatusLabel, taskMeta, todayIn, type Collection, type Project } from '@life/domain';
import { Badge, Button, Empty, ListRow, Panel, Row, Section, TaskRow, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { accountLabel, useAccounts, useBanks } from '@/lib/money';
import { phoneTz, useAddCollection, useCollect, useDeleteCollection, useDeleteMilestone, useUpdateCollection, useCollections, useMilestones, useProject, useSaveMilestone, useSaveProject, useSetTaskDone, useTasks } from '@/lib/tasks';
import { useTheme } from '@/theme';

/** One project: what it pays and costs, its milestones, the payments to collect, and its tasks. */
export default function ProjectSheet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const project = useProject(id);
  const { colors } = useTheme();
  if (project.isPending) return <QueryState error={project.error} onRetry={() => project.refetch()} />;
  if (!project.data) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: 24 }}>
        <Empty>This project was deleted.</Empty>
      </View>
    );
  }
  return <Detail project={project.data} />;
}

function Detail({ project: p }: { project: Project }) {
  const { colors } = useTheme();
  const today = todayIn(phoneTz);
  const milestones = useMilestones(p.id).data ?? [];
  const collections = useCollections(p.id).data ?? [];
  const tasks = (useTasks().data ?? []).filter((t) => t.projectId === p.id && t.status !== 'done');
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const banks = useBanks().data;
  const saveProject = useSaveProject();
  const saveMilestone = useSaveMilestone(p.id);
  const addCollection = useAddCollection(p.id);
  const collect = useCollect();
  const deleteMilestone = useDeleteMilestone();
  const updateCollection = useUpdateCollection();
  const deleteCollection = useDeleteCollection();
  /** The due date picker: shown at the top while you choose a date for a milestone or a payment. */
  const [datePick, setDatePick] = useState<{ title: string; value: Date; onSave: (iso: string | null) => void } | null>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const pickDate = (title: string, current: string | null, onSave: (iso: string | null) => void) => {
    scroller.current?.scrollTo({ y: 0, animated: true }); // the panel is at the top
    const [y, m, d] = (current ?? '').split('-').map(Number);
    setDatePick({ title, value: current && y ? new Date(y, m! - 1, d) : new Date(), onSave });
  };
  const setDone = useSetTaskDone();

  const money = (n: number) => formatMoney(n, p.currency);
  /** Sum of payments, per currency: "45,000 EGP" or "30,000 EGP + 500 USD" */
  const totalOf = (list: Collection[]) => {
    const by = new Map<string, number>();
    for (const c of list) by.set(c.currency, (by.get(c.currency) ?? 0) + c.amountMinor);
    return [...by].map(([cur, n]) => formatMoney(n, cur as Project['currency'])).join(' + ');
  };
  const outstanding = Math.max(0, (p.incomeMinor ?? p.plannedMinor) - p.collectedMinor);
  const onError = (title: string) => (e: Error) => Alert.alert(title, e.message);
  const accountName = (id: string | null) => {
    const a = accounts.find((x) => x.id === id);
    return a ? accountLabel(a, banks) : null;
  };

  function setMoney(field: 'incomeMinor' | 'budgetMinor') {
    const label = field === 'incomeMinor' ? 'Income' : 'Budget';
    const current = p[field] ? String(p[field]! / 100) : '';
    Alert.prompt(
      `${label} (${p.currency})`,
      field === 'incomeMinor' ? 'What the project pays you in total.' : 'What the project may cost you.',
      (value) => {
        const text = value?.trim() ?? '';
        const minor = text ? parseAmountToMinor(text) : null;
        if (text && !minor) return Alert.alert('Enter an amount', 'For example 30000 or 1,250.50');
        saveProject.mutate({ id: p.id, input: { [field]: minor } }, { onError: onError('Could not save') });
      },
      'plain-text',
      current,
      'decimal-pad',
    );
  }

  function addMilestone() {
    Alert.prompt('New milestone', 'For example “Design approved”.', (value) => {
      const title = value?.trim();
      if (title) saveMilestone.mutate({ input: { title } }, { onError: onError('Could not add the milestone') });
    });
  }

  /** Tap a milestone: rename it, change its date, or delete it. */
  function editMilestone(m: (typeof milestones)[number]) {
    const options = ['Rename', 'Change due date', 'Delete', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: m.title, options, cancelButtonIndex: 3, destructiveButtonIndex: 2, tintColor: colors.nile }, (i) => {
      if (i === 0) {
        Alert.prompt('Rename milestone', undefined, (value) => {
          const title = value?.trim();
          if (title) saveMilestone.mutate({ id: m.id, input: { title } }, { onError: onError('Could not save') });
        }, 'plain-text', m.title);
      } else if (i === 1) {
        pickDate(`Due date · ${m.title}`, m.dueOn, (dueOn) => saveMilestone.mutate({ id: m.id, input: { dueOn } }, { onError: onError('Could not save') }));
      } else if (i === 2) {
        Alert.alert(`Delete “${m.title}”?`, 'Its tasks and payments stay, without the milestone.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => deleteMilestone.mutate(m.id, { onError: onError('Could not delete') }) },
        ]);
      }
    });
  }

  function addPayment() {
    Alert.prompt('New payment', 'What is it for? For example “First half”.', (value) => {
      const title = value?.trim();
      if (!title) return;
      Alert.prompt(
        `Amount (${p.currency})`,
        title,
        (amount) => {
          const amountMinor = parseAmountToMinor(amount ?? '');
          if (!amountMinor) return Alert.alert('Enter an amount', 'For example 15000');
          // Last step: the due date. "No date" adds it without one; Cancel drops the new payment.
          const create = (milestoneId: string | null) =>
            pickDate(`Due date · ${title}`, null, (dueOn) => addCollection.mutate({ title, amountMinor, currency: p.currency, milestoneId, dueOn }, { onError: onError('Could not add the payment') }));
          const pick = milestones.filter((m) => !m.done);
          if (!pick.length) return create(null);
          // Tie it to a milestone, or leave it loose
          const options = [...pick.map((m) => m.title), 'No milestone', 'Cancel'];
          ActionSheetIOS.showActionSheetWithOptions({ title: 'Milestone', options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
            if (i === options.length - 1) return;
            create(pick[i]?.id ?? null);
          });
        },
        'plain-text',
        '',
        'decimal-pad',
      );
    });
  }

  /** Tap a payment: collect it, or rename it, change its amount, date or account, or delete it. A collected one keeps its amount and account. */
  function editPayment(c: Collection) {
    const open = !c.transactionId;
    const labels = [...(open ? ['Collect…'] : []), 'Rename', 'Change due date', ...(open ? ['Change amount', 'Change landing account'] : []), 'Delete', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: `${c.title} · ${money(c.amountMinor)}`, options: labels, cancelButtonIndex: labels.length - 1, destructiveButtonIndex: labels.length - 2, tintColor: colors.nile }, (i) => {
      const choice = labels[i];
      const save = (input: Parameters<typeof updateCollection.mutate>[0]['input']) => updateCollection.mutate({ id: c.id, input }, { onError: onError('Could not save') });
      if (choice === 'Collect…') collectPayment(c);
      else if (choice === 'Rename') {
        Alert.prompt('Rename payment', undefined, (v) => v?.trim() && save({ title: v.trim() }), 'plain-text', c.title);
      } else if (choice === 'Change due date') {
        pickDate(`Due date · ${c.title}`, c.dueOn, (dueOn) => save({ dueOn }));
      } else if (choice === 'Change amount') {
        Alert.prompt(`Amount (${p.currency})`, c.title, (v) => {
          const minor = parseAmountToMinor(v ?? '');
          if (!minor) return Alert.alert('Enter an amount', 'For example 15000');
          save({ amountMinor: minor });
        }, 'plain-text', String(c.amountMinor / 100), 'decimal-pad');
      } else if (choice === 'Change landing account') {
        const names = [...accounts.map((a) => accountLabel(a, banks)), 'Cancel'];
        ActionSheetIOS.showActionSheetWithOptions({ title: 'Lands in', options: names, cancelButtonIndex: names.length - 1, tintColor: colors.nile }, (k) => {
          const a = accounts[k];
          if (a) save({ accountId: a.id });
        });
      } else if (choice === 'Delete') {
        Alert.alert(`Delete “${c.title}”?`, c.transactionId ? 'The money stays in your account; only the plan goes.' : undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => deleteCollection.mutate(c.id, { onError: onError('Could not delete') }) },
        ]);
      }
    });
  }

  /** Where the money landed: the account you choose adds it as income. */
  function collectPayment(c: Collection) {
    if (c.transactionId) return;
    const options = [...accounts.map((a) => accountLabel(a, banks)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: `${c.title} · ${money(c.amountMinor)} landed in`, options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
      const account = accounts[i];
      if (!account) return;
      collect.mutate({ id: c.id, input: { accountId: account.id } }, { onError: onError('Could not collect it') });
    });
  }

  return (
    <ScrollView ref={scroller} style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 24, paddingBottom: 48, gap: 20 }}>
      <Row between>
        <Button variant="ghost" onPress={() => router.back()}>
          Close
        </Button>
        <Badge tone={p.status === 'active' ? 'nile' : 'neutral'}>{projectStatusLabel[p.status]}</Badge>
      </Row>
      <View style={{ gap: 2 }}>
        <Text variant="section" accessibilityRole="header">
          {p.name}
        </Text>
        <Text variant="label" tone="muted">
          {[projectAreaLabel[p.area], p.dueOn ? `due ${p.dueOn}` : ''].filter(Boolean).join(' · ')}
        </Text>
      </View>

      {datePick ? (
        <Panel>
          <Text variant="bodyMedium">{datePick.title}</Text>
          <Row between>
            <Text tone="muted">Date</Text>
            <DateTimePicker
              value={datePick.value}
              mode="date"
              display="compact"
              onChange={(_, d) => d && setDatePick((cur) => (cur ? { ...cur, value: d } : cur))}
              accentColor={colors.nile}
              accessibilityLabel="Due date"
            />
          </Row>
          <Row gap={8}>
            <Button
              variant="primary"
              onPress={() => {
                const d = datePick.value;
                const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                datePick.onSave(iso);
                setDatePick(null);
              }}
            >
              Save date
            </Button>
            <Button
              onPress={() => {
                datePick.onSave(null);
                setDatePick(null);
              }}
            >
              No date
            </Button>
            <Button variant="ghost" onPress={() => setDatePick(null)}>
              Cancel
            </Button>
          </Row>
        </Panel>
      ) : null}

      <Section title="Money">
        <Panel list>
          <ListRow label="Income" value={p.incomeMinor ? money(p.incomeMinor) : 'Set'} onPress={() => setMoney('incomeMinor')} />
          <ListRow label="Collected" value={money(p.collectedMinor)} />
          <ListRow label="Still to collect" value={money(outstanding)} />
          <ListRow label="Budget" value={p.budgetMinor ? money(p.budgetMinor) : 'Set'} onPress={() => setMoney('budgetMinor')} />
          <ListRow label="Spent" value={money(p.spentMinor)} />
          {p.budgetMinor ? <ListRow label="Left of budget" value={money(p.budgetMinor - p.spentMinor)} /> : null}
        </Panel>
      </Section>

      <Section title={`Milestones${p.milestoneCount ? ` · ${p.milestonesDone}/${p.milestoneCount}` : ''}`}>
        <Panel list>
          {milestones.map((m) => (
            <TaskRow
              key={m.id}
              title={m.title}
              meta={[m.dueOn ? `due ${m.dueOn}` : '', collections.filter((c) => c.milestoneId === m.id).map((c) => `${c.title} ${money(c.amountMinor)}`).join(', ')].filter(Boolean).join(' · ')}
              done={m.done}
              overdue={!m.done && !!m.dueOn && m.dueOn < today}
              onToggle={(done) => saveMilestone.mutate({ id: m.id, input: { done } }, { onError: onError('Could not save') })}
              onPress={() => editMilestone(m)}
            />
          ))}
          <ListRow icon="plus" label="Add milestone" onPress={addMilestone} />
        </Panel>
      </Section>

      <Section title="Payments">
        <Panel list>
          {collections.map((c) => (
            <ListRow
              key={c.id}
              label={`${c.title}${c.dueOn && !c.transactionId ? ` · ${c.dueOn}` : ''}`}
              value={c.transactionId ? `${money(c.amountMinor)} · collected${accountName(c.accountId) ? ` in ${accountName(c.accountId)}` : ''}` : `${money(c.amountMinor)} · tap to edit or collect`}
              onPress={() => editPayment(c)}
            />
          ))}
          {collections.length ? <ListRow label="Total expected" value={totalOf(collections)} /> : null}
          <ListRow icon="plus" label="Add payment" onPress={addPayment} />
        </Panel>
        <Text variant="label" tone="muted">
          Money that arrived by bank message: open it in Money and choose “Project payment”.
        </Text>
      </Section>

      <Section title="Tasks">
        <Panel list>
          {tasks.map((t) => (
            <TaskRow
              key={t.id}
              title={t.title}
              meta={taskMeta(t, milestones.find((m) => m.id === t.milestoneId)?.title ?? null, today, phoneTz).replace(/^No project/, 'No milestone')}
              phone={t.ctaPhone}
              phoneLabel={t.ctaLabel}
              onToggle={(done) => setDone.mutate({ id: t.id, done }, { onError: onError('Could not save') })}
              onPress={() => router.push({ pathname: '/task/new', params: { id: t.id } })}
            />
          ))}
          <ListRow icon="plus" label="Add task" onPress={() => router.push({ pathname: '/task/new', params: { project: p.id } })} />
        </Panel>
      </Section>
    </ScrollView>
  );
}
