import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { ActionSheetIOS, Alert } from '@/lib/dialogs';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Field, Input, ListRow, Panel, Row, Text } from '@/components/ui';
import { useCreateCourse, usePhases } from '@/lib/learning';
import { makeStyles, useTheme } from '@/theme';

const toInt = (v: string) => (v.trim() === '' ? null : Math.max(1, Math.round(Number(v))) || null);

/** Add a course to a phase (?phase=). */
export default function NewCourseSheet() {
  const { phase: phaseParam } = useLocalSearchParams<{ phase?: string }>();
  const phases = usePhases().data ?? [];
  const create = useCreateCourse();
  const s = useStyles();
  const { colors } = useTheme();
  const [phase, setPhase] = useState<number | null>(phaseParam ? Number(phaseParam) : null);
  const [title, setTitle] = useState('');
  const [provider, setProvider] = useState('');
  const [platform, setPlatform] = useState('');
  const [hours, setHours] = useState('');
  const [url, setUrl] = useState('');
  const chosen = phases.find((p) => p.phase === (phase ?? phases[0]?.phase));

  function pickPhase() {
    const options = [...phases.map((p) => `Phase ${p.phase} · ${p.name}`), 'Cancel'];
    ActionSheetIOS.showActionSheetWithOptions({ title: 'Phase', options, cancelButtonIndex: options.length - 1, tintColor: colors.nile }, (i) => {
      if (i < phases.length) setPhase(phases[i]!.phase);
    });
  }

  function save() {
    if (!chosen) return Alert.alert('Add a phase first', 'A course lives in a phase.');
    if (!title.trim()) return Alert.alert('Give the course a title');
    create.mutate(
      { phase: chosen.phase, title: title.trim(), provider: provider.trim() || null, platform: platform.trim() || null, hours: toInt(hours), url: url.trim() || null },
      { onSuccess: () => router.back(), onError: (e) => Alert.alert('Could not add the course', e.message) },
    );
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
        <Row between>
          <Button variant="ghost" onPress={() => router.back()}>
            Cancel
          </Button>
          <Text variant="section" accessibilityRole="header">
            New course
          </Text>
          <Button variant="ghost" onPress={save} disabled={create.isPending}>
            Save
          </Button>
        </Row>
        <Field label="Title">
          <Input value={title} onChangeText={setTitle} placeholder="Master the Coding Interview" autoFocus accessibilityLabel="Title" />
        </Field>
        <Panel list>
          <ListRow label="Phase" value={chosen ? `${chosen.phase} · ${chosen.name}` : 'None yet'} onPress={pickPhase} />
        </Panel>
        <Row gap={12}>
          <View style={{ flex: 1 }}>
            <Field label="Taught by">
              <Input value={provider} onChangeText={setProvider} accessibilityLabel="Taught by" />
            </Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Platform">
              <Input value={platform} onChangeText={setPlatform} placeholder="Udemy" accessibilityLabel="Platform" />
            </Field>
          </View>
        </Row>
        <Field label="Estimated hours">
          <Input value={hours} onChangeText={setHours} keyboardType="number-pad" accessibilityLabel="Estimated hours" />
        </Field>
        <Field label="Course page">
          <Input value={url} onChangeText={setUrl} autoCapitalize="none" keyboardType="url" placeholder="https://" accessibilityLabel="Course page" />
        </Field>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles(() => ({
  sheet: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 40, gap: 20 },
}));
