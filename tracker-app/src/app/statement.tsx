import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { StatementFormat } from '@life/domain';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { DateTimePicker } from '@/components/ui/date-picker';
import { Button, Field, Panel, Row, Segmented, Text } from '@/components/ui';
import { useApi } from '@/lib/api';
import { useAccounts } from '@/lib/money';
import { openFileWhenReady } from '@/lib/open-file';
import { makeStyles, useTheme } from '@/theme';

const pad = (n: number) => String(n).padStart(2, '0');
/** The day a picker shows, as YYYY-MM-DD (the phone's own calendar day). */
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Account statement (كشف حساب): one account or all, between two days, as PDF or Excel. Opens in the browser to share or save. */
export default function StatementSheet() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  const api = useApi();
  const s = useStyles();
  const { colors } = useTheme();
  const accounts = useAccounts().data ?? [];
  const [account, setAccount] = useState<string | undefined>(accountId);
  const [from, setFrom] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [to, setTo] = useState(() => new Date());
  const [format, setFormat] = useState<StatementFormat>('pdf');
  const [busy, setBusy] = useState(false);

  const chosen = accounts.find((a) => a.id === account);
  const listed = accounts.filter((a) => !a.archived || a.id === account);

  function pickAccount() {
    const labels = ['All accounts', ...listed.map((a) => (a.last4 ? `${a.name} ••${a.last4}` : a.name)), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Account', options: labels, cancelButtonIndex: labels.length - 1, tintColor: colors.nile }, (i) => {
      if (i === 0) setAccount(undefined);
      else if (i < labels.length - 1) setAccount(listed[i - 1]?.id);
    });
  }

  function download() {
    if (ymd(from) > ymd(to)) return Alert.alert('Check the days', 'The start day has to be on or before the end day.');
    // Opened now, in the tap: the web app can only open a new tab from a tap.
    const file = openFileWhenReady();
    setBusy(true);
    api.statements
      .link({ accountId: account, from: ymd(from), to: ymd(to), format })
      .then((link) => file.open(link.url))
      .catch((e: Error) => {
        file.cancel();
        Alert.alert('Could not make the statement', e.message);
      })
      .finally(() => setBusy(false));
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={s.sheet}>
      <Row between>
        <Button variant="ghost" onPress={() => router.back()}>
          Close
        </Button>
        <Text variant="section" accessibilityRole="header">
          Account statement
        </Text>
        <View style={{ width: 56 }} />
      </Row>

      <Panel list>
        <Pressable onPress={pickAccount} accessibilityRole="button" accessibilityLabel={`Account: ${chosen?.name ?? 'all accounts'}`} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
          <Text style={{ flex: 1 }}>Account</Text>
          <Text tone="muted" numberOfLines={1} style={{ maxWidth: '60%' }}>
            {chosen ? chosen.name : 'All accounts'}
          </Text>
        </Pressable>
        <View style={s.row}>
          <Text style={{ flex: 1 }}>From</Text>
          <DateTimePicker value={from} mode="date" display="compact" maximumDate={to} onChange={(_, d) => d && setFrom(d)} accentColor={colors.nile} accessibilityLabel="From" />
        </View>
        <View style={s.row}>
          <Text style={{ flex: 1 }}>To</Text>
          <DateTimePicker value={to} mode="date" display="compact" minimumDate={from} onChange={(_, d) => d && setTo(d)} accentColor={colors.nile} accessibilityLabel="To" />
        </View>
      </Panel>

      <Field label="File">
        <Segmented
          label="File type"
          value={format}
          onChange={setFormat}
          options={[
            { value: 'pdf', label: 'PDF' },
            { value: 'xlsx', label: 'Excel' },
          ]}
        />
      </Field>

      <Text variant="label" tone="muted">
        Opening balance on the first day, every transaction with its running balance, and the closing balance. Transfers show on both accounts. It opens in the browser, where you can share it or save it to Files.
      </Text>

      <Button variant="primary" block icon="download" disabled={busy} onPress={download}>
        {busy ? 'Making the statement…' : `Get ${format === 'pdf' ? 'PDF' : 'Excel file'}`}
      </Button>
    </ScrollView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 48 },
}));
