import * as Updates from 'expo-updates';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useServices } from '@/data/services';

/** Plan, sync state and over-the-air update status (EAS Update channel and update id). */
export default function Settings() {
  const { usage, pendingUploads, online } = useServices();
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);

  const checkUpdate = async () => {
    if (!Updates.isEnabled) return setUpdateMsg('Updates are off in development builds.');
    const res = await Updates.checkForUpdateAsync();
    if (!res.isAvailable) return setUpdateMsg('You have the latest version.');
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
  };

  return (
    <Screen title="Settings">
      <Card>
        <ThemedText>Plan: {usage?.plan ?? 'unknown'}</ThemedText>
        <ThemedText>Scans this month: {usage ? `${usage.scansUsed} / ${usage.scansLimit}` : '-'}</ThemedText>
        <ThemedText>
          Network: {online ? 'online' : 'offline'} · {pendingUploads} uploads waiting
        </ThemedText>
      </Card>
      <Card>
        <ThemedText>Channel: {Updates.channel ?? 'none'}</ThemedText>
        <ThemedText type="small">Update: {Updates.updateId ?? 'embedded'}</ThemedText>
        <Pressable accessibilityRole="button" style={styles.button} onPress={checkUpdate}>
          <ThemedText style={{ color: '#fff' }}>Check for update</ThemedText>
        </Pressable>
        {updateMsg && <ThemedText type="small">{updateMsg}</ThemedText>}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ button: { backgroundColor: '#495057', padding: 12, borderRadius: 12, alignItems: 'center' } });
