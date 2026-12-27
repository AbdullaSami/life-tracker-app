import { useRef, useState, type ComponentRef } from 'react';
import { Linking, Platform, ScrollView, Share, View } from 'react-native';
import { DateTimePicker } from '@/components/ui/date-picker';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { router, useLocalSearchParams } from 'expo-router';
import { bySortOrder, currencies, formatMoney, parseAmountToMinor, projectAreaLabel, projectAreas, projectStatusLabel, projectStatuses, taskMeta, todayIn, type Collection, type Project } from '@life/domain';
import { Badge, Button, Empty, ListRow, Panel, Row, Section, SortableList, TaskRow, Text } from '@/components/ui';
import { QueryState } from '@/components/shell/query-state';
import { accountLabel, useAccounts, useBanks, useTransactions } from '@/lib/money';
import { phoneTz, useAddCollection, useCollect, useDeleteCollection, useDeleteMilestone, useDeleteProject, useUpdateCollection, useCollections, useMilestones, useProject, useReorder, useSaveMilestone, useSaveProject, useSetTaskDone, useShareProject, useTasks } from '@/lib/tasks';
import { config } from '@/lib/config';
import { useApi } from '@/lib/api';
import { useSettings } from '@/lib/settings';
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
  // In your order (drag the grip on a row); paid payments and done milestones stay where you put them
  const milestones = [...(useMilestones(p.id).data ?? [])].sort(bySortOrder);
  const collections = [...(useCollections(p.id).data ?? [])].sort(bySortOrder);
  const tasks = (useTasks().data ?? []).filter((t) => t.projectId === p.id && t.status !== 'done').sort(bySortOrder);
  const reorder = useReorder(p.id);
  /** While a row is dragged the page holds still, so the finger moves the row. */
  const [dragging, setDragging] = useState(false);
  const saveOrder = (kind: 'tasks' | 'milestones' | 'collections') => (ids: string[]) => reorder.mutate({ kind, ids }, { onError: onError('Could not save the order') });
  const accounts = (useAccounts().data ?? []).filter((a) => !a.archived);
  const banks = useBanks().data;
  const saveProject = useSaveProject();
  const saveMilestone = useSaveMilestone(p.id);
  const addCollection = useAddCollection(p.id);
  const collect = useCollect();
  const deleteMilestone = useDeleteMilestone();
  const updateCollection = useUpdateCollection();
  const deleteCollection = useDeleteCollection();
  const deleteProject = useDeleteProject();
  const share = useShareProject();
  const api = useApi();
  const settings = useSettings();
  const expenses = (useTransactions({ projectId: p.id, direction: 'out', limit: 20 }).data?.pages ?? []).flatMap((page) => page.items);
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

  const site = Platform.OS === 'web' ? window.location.origin : config.apiUrl;

  /** The invoice lives behind the client link: your name goes on it, and the link is turned on if it is off. */
  function openInvoice() {
    const go = async () => {
      try {
        const token = p.shareToken ?? (await share.mutateAsync({ id: p.id, on: true }))?.shareToken;
        if (token) await Linking.openURL(`${site}/p/${token}/invoice`);
      } catch (e) {
        onError('Could not open the invoice')(e as Error);
      }
    };
    if (settings.data?.invoiceName) return void go();
    Alert.prompt('Your name on invoices', 'It is printed at the top. You can change it later on the dashboard.', (v) => {
      const name = v?.trim();
      if (!name) return;
      api.settings.update({ invoiceName: name }).then(() => settings.refetch()).then(go, onError('Could not save'));
    });
  }

  /** The link on the invoice's Pay now button: an InstaPay link or a payment page. */
  function paymentLink() {
    Alert.prompt(
      'Payment link',
      'An InstaPay link or a payment page, starting with https://. The client gets a Pay now button. Leave empty to remove it.',
      (v) => {
        const link = v?.trim() ?? '';
        if (link && !/^https:\/\/\S+$/i.test(link)) return Alert.alert('Use a link that starts with https://');
        api.settings.update({ invoicePaymentLink: link || null }).then(() => settings.refetch(), onError('Could not save'));
      },
      'plain-text',
      settings.data?.invoicePaymentLink ?? '',
      'url',
    );
  }

  /** Copy or open the client's read-only link, make a new one, or stop sharing. */
  function clientLink() {
    if (!p.shareToken) return share.mutate({ id: p.id, on: true }, { onSuccess: (r) => r?.shareToken && Alert.alert('Client link is on', 'Open the project menu, Client link, to copy it.'), onError: onError('Could not share') });
    const url = `${site}/p/${p.shareToken}`;
    const options = ['Share or copy link', 'Open client view', 'New link', 'Stop sharing', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Client link', options, cancelButtonIndex: 4, destructiveButtonIndex: 3, tintColor: colors.nile }, (i) => {
      if (i === 0) {
        if (Platform.OS === 'web') void navigator.clipboard.writeText(url).then(() => Alert.alert('Link copied'));
        else void Share.share({ message: url });
      }
      else if (i === 1) void Linking.openURL(url);
      else if (i === 2) Alert.alert('Make a new link?', 'The old one stops working.', [{ text: 'Cancel', style: 'cancel' }, { text: 'New link', onPress: () => share.mutate({ id: p.id, on: true }, { onError: onError('Could not share') }) }]);
      else if (i === 3) Alert.alert('Stop sharing?', 'The link stops working.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Stop sharing', style: 'destructive', onPress: () => share.mutate({ id: p.id, on: false }, { onError: onError('Could not stop sharing') }) }]);
    });
  }

  /** The project's own details: name, status, area, due date, currency, or delete it. */
  function editProject() {
    const options = ['Rename', 'Status', 'Area', 'Due date', 'Currency', 'Invoice', 'Payment link', p.shareToken ? 'Client link' : 'Create client link', 'Delete project', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: p.name, options, cancelButtonIndex: 9, destructiveButtonIndex: 8, tintColor: colors.nile }, (i) => {
      const save = (input: Parameters<typeof saveProject.mutate>[0]['input']) => saveProject.mutate({ id: p.id, input }, { onError: onError('Could not save') });
      const choose = <T extends string>(title: string, values: readonly T[], label: (v: T) => string, set: (v: T) => void) => {
        const names = [...values.map(label), 'Cancel'];
        ActionSheetIOS.showActionSheetWithOptions({ title, options: names, cancelButtonIndex: names.length - 1, tintColor: colors.nile }, (k) => {
          const v = values[k];
          if (v) set(v);
        });
      };
      if (i === 0) Alert.prompt('Rename project', undefined, (v) => v?.trim() && save({ name: v.trim() }), 'plain-text', p.name);
      else if (i === 1) choose('Status', projectStatuses, (v) => projectStatusLabel[v], (status) => save({ status }));
      else if (i === 2) choose('Area', projectAreas, (v) => projectAreaLabel[v], (area) => save({ area }));
      else if (i === 3) pickDate('Project due date', p.dueOn, (dueOn) => save({ dueOn }));
      else if (i === 4) choose('Currency', currencies, (v) => v, (currency) => save({ currency }));
      else if (i === 5) openInvoice();
      else if (i === 6) paymentLink();
      else if (i === 7) clientLink();
      else if (i === 8) {
        Alert.alert(`Delete “${p.name}”?`, `Its ${p.openTaskCount} open tasks stay, without a project. Milestones and payments go with it; money already collected stays in your accounts.`, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => deleteProject.mutate(p.id, { onSuccess: () => router.back(), onError: onError('Could not delete') }) },
        ]);
      }
    });
  }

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
    const options = ['Rename', 'Change due date', 'Edit notes', 'Delete', 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: m.title, options, cancelButtonIndex: 4, destructiveButtonIndex: 3, tintColor: colors.nile }, (i) => {
      if (i === 0) {
        Alert.prompt('Rename milestone', undefined, (value) => {
          const title = value?.trim();
          if (title) saveMilestone.mutate({ id: m.id, input: { title } }, { onError: onError('Could not save') });
        }, 'plain-text', m.title);
      } else if (i === 1) {
        pickDate(`Due date · ${m.title}`, m.dueOn, (dueOn) => saveMilestone.mutate({ id: m.id, input: { dueOn } }, { onError: onError('Could not save') }));
      } else if (i === 2) {
        Alert.prompt('Milestone notes', m.title, (value) => saveMilestone.mutate({ id: m.id, input: { notes: value?.trim() || null } }, { onError: onError('Could not save') }), 'plain-text', m.notes ?? '');
      } else if (i === 3) {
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
          const create = (milestoneId: string | null) => {
            // Where it should land: pick an account now, or leave it for when the money arrives
            const names = [...accounts.map((a) => accountLabel(a, banks)), 'Choose when it arrives', 'Cancel'];
            ActionSheetIOS.showActionSheetWithOptions({ title: 'Lands in', options: names, cancelButtonIndex: names.length - 1, tintColor: colors.nile }, (k) => {
              if (k === names.length - 1) return;
              const accountId = accounts[k]?.id ?? null;
              pickDate(`Due date · ${title}`, null, (dueOn) => addCollection.mutate({ title, amountMinor, currency: p.currency, milestoneId, dueOn, accountId }, { onError: onError('Could not add the payment') }));
            });
          };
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
      // What actually arrived may differ from the plan
      Alert.prompt(`Amount received (${c.currency})`, `${c.title} · into ${accountLabel(account, banks)}`, (value) => {
        const amountMinor = parseAmountToMinor(value ?? '');
        if (!amountMinor) return Alert.alert('Enter an amount', 'For example 15000');
        collect.mutate({ id: c.id, input: { accountId: account.id, amountMinor } }, { onError: onError('Could not collect it') });
      }, 'plain-text', String(c.amountMinor / 100), 'decimal-pad');
    });
  }

  return (
    <ScrollView ref={scroller} scrollEnabled={!dragging} style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ padding: 24, paddingBottom: 48, gap: 20 }}>
      <Row between>
        <Button variant="ghost" onPress={() => router.back()}>
          Close
        </Button>
        <Row gap={8}>
          <Badge tone={p.status === 'active' ? 'nile' : 'neutral'}>{projectStatusLabel[p.status]}</Badge>
          <Button variant="ghost" onPress={openInvoice} disabled={share.isPending}>
            Invoice
          </Button>
          <Button variant="ghost" onPress={editProject}>
            Edit
          </Button>
        </Row>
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
          {milestones.length ? (
            <SortableList
              ids={milestones.map((m) => m.id)}
              label={(id) => milestones.find((m) => m.id === id)?.title ?? 'milestone'}
              onReorder={saveOrder('milestones')}
              onDragChange={setDragging}
              renderItem={(id, grip) => {
                const m = milestones.find((x) => x.id === id)!;
                return (
                  <Row gap={6} style={{ alignItems: 'flex-start' }}>
                    {milestones.length > 1 ? grip : null}
                    <View style={{ flex: 1 }}>
                      <TaskRow
                        title={m.title}
                        meta={[m.dueOn ? `due ${m.dueOn}` : '', collections.filter((c) => c.milestoneId === m.id).map((c) => `${c.title} ${money(c.amountMinor)}`).join(', ')].filter(Boolean).join(' · ')}
                        done={m.done}
                        overdue={!m.done && !!m.dueOn && m.dueOn < today}
                        onToggle={(done) => saveMilestone.mutate({ id: m.id, input: { done } }, { onError: onError('Could not save') })}
                        onPress={() => editMilestone(m)}
                      />
                    </View>
                  </Row>
                );
              }}
            />
          ) : null}
          <ListRow icon="plus" label="Add milestone" onPress={addMilestone} />
        </Panel>
      </Section>

      <Section title="Payments">
        <Panel list>
          {collections.length ? (
            <SortableList
              ids={collections.map((c) => c.id)}
              label={(id) => collections.find((c) => c.id === id)?.title ?? 'payment'}
              onReorder={saveOrder('collections')}
              onDragChange={setDragging}
              renderItem={(id, grip) => {
                const c = collections.find((x) => x.id === id)!;
                return (
                  <Row gap={6}>
                    {collections.length > 1 ? grip : null}
                    <View style={{ flex: 1 }}>
                      <ListRow
                        label={`${c.title}${c.dueOn && !c.transactionId ? ` · ${c.dueOn}` : ''}`}
                        value={c.transactionId ? `${money(c.amountMinor)} · collected${accountName(c.accountId) ? ` in ${accountName(c.accountId)}` : ''}` : `${money(c.amountMinor)} · tap to edit or collect`}
                        onPress={() => editPayment(c)}
                      />
                    </View>
                  </Row>
                );
              }}
            />
          ) : null}
          {collections.length ? <ListRow label="Total expected" value={totalOf(collections)} /> : null}
          <ListRow icon="plus" label="Add payment" onPress={addPayment} />
        </Panel>
        <Text variant="label" tone="muted">
          Hold the grip on the left to put payments in your order: the invoice lists them the same way. Money that arrived by bank message: open it in Money and choose “Project payment”.
        </Text>
      </Section>

      {expenses.length ? (
        <Section title="Expenses">
          <Panel list>
            {expenses.map((x) => (
              <ListRow key={x.id} label={x.merchant ?? x.note ?? 'Expense'} value={formatMoney(x.amountMinor, x.currency)} onPress={() => router.push({ pathname: '/transaction/[id]', params: { id: x.id } })} />
            ))}
          </Panel>
        </Section>
      ) : null}

      <Section title="Tasks">
        <Panel list>
          {tasks.length ? (
            <SortableList
              ids={tasks.map((t) => t.id)}
              label={(id) => tasks.find((t) => t.id === id)?.title ?? 'task'}
              onReorder={saveOrder('tasks')}
              onDragChange={setDragging}
              renderItem={(id, grip) => {
                const t = tasks.find((x) => x.id === id)!;
                return (
                  <Row gap={6} style={{ alignItems: 'flex-start' }}>
                    {tasks.length > 1 ? grip : null}
                    <View style={{ flex: 1 }}>
                      <TaskRow
                        title={t.title}
                        meta={taskMeta(t, milestones.find((m) => m.id === t.milestoneId)?.title ?? null, today, phoneTz).replace(/^No project/, 'No milestone')}
                        phone={t.ctaPhone}
                        phoneLabel={t.ctaLabel}
                        onToggle={(done) => setDone.mutate({ id: t.id, done }, { onError: onError('Could not save') })}
                        onPress={() => router.push({ pathname: '/task/new', params: { id: t.id } })}
                      />
                    </View>
                  </Row>
                );
              }}
            />
          ) : null}
          <ListRow icon="plus" label="Add task" onPress={() => router.push({ pathname: '/task/new', params: { project: p.id } })} />
        </Panel>
      </Section>
    </ScrollView>
  );
}
