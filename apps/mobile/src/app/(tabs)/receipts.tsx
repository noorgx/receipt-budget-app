import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useServices } from '@/data/services';
import { formatMoney } from '@/lib/format';

const STATUS: Record<string, string> = {
  queued: 'Waiting',
  processing: 'Reading...',
  done: '',
  needs_review: 'Check this',
  failed: 'Could not read',
};

export default function ReceiptsScreen() {
  const { receipts, refresh } = useServices();
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = receipts.some((r) => r.status === 'queued' || r.status === 'processing');

  // Poll while extractions run: 3 s, slowing to 15 s.
  useEffect(() => {
    if (!inFlight) return;
    let delay = 3000;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await refresh();
      delay = Math.min(15_000, delay * 1.5);
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, delay);
    return () => clearTimeout(timer);
  }, [inFlight, refresh]);

  return (
    <Screen
      title="Receipts"
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await refresh();
        setRefreshing(false);
      }}
    >
      {receipts.length === 0 && <ThemedText themeColor="textSecondary">No receipts yet. Scan one from the Scan tab.</ThemedText>}
      {receipts.map((r) => (
        <Link key={r.id} href={{ pathname: '/receipt/[id]', params: { id: r.id } }} asChild>
          <Pressable accessibilityRole="button">
            <Card>
              <View style={styles.row}>
                <ThemedText style={{ flex: 1 }} numberOfLines={1}>
                  {r.merchant ?? 'New receipt'}
                </ThemedText>
                <ThemedText type="smallBold">{r.totalMinor !== null && r.currency ? formatMoney(r.totalMinor, r.currency) : ''}</ThemedText>
              </View>
              <ThemedText type="small" themeColor="textSecondary">
                {r.purchasedOn ?? r.createdAt.slice(0, 10)}
                {STATUS[r.status] ? ` · ${STATUS[r.status]}` : ''}
              </ThemedText>
            </Card>
          </Pressable>
        </Link>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 8 } });
