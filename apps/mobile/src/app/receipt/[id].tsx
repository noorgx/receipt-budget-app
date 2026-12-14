import { CATEGORIES, type Category } from '@receipts/core';
import { useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useServices } from '@/data/services';
import { CATEGORY_COLOR, CATEGORY_LABEL, formatMoney } from '@/lib/format';

const REASON: Record<string, string> = {
  lines_do_not_add_up: 'The items do not add up to the total.',
  line_math: 'A quantity times price does not match its line.',
  no_lines: 'No items were found.',
  future_date: 'The date is in the future.',
};

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { receipts, store, refresh } = useServices();
  const r = receipts.find((x) => x.id === id);
  if (!r)
    return (
      <Screen title="Receipt">
        <ThemedText>Not found.</ThemedText>
      </Screen>
    );

  /** Tap a category chip to cycle it; the fix is queued and synced. */
  const recategorize = async (index: number) => {
    const next = r.lines.map((l, i) =>
      i === index ? { ...l, category: CATEGORIES[(CATEGORIES.indexOf(l.category as Category) + 1) % CATEGORIES.length]! } : l,
    );
    const updatedAt = Date.now();
    await store.upsertReceipts([{ ...r, lines: next, updatedAt }]);
    await store.addPendingEdit({ id: r.id, lines: next, updatedAt, deleted: false });
    await refresh();
  };

  return (
    <Screen title={r.merchant ?? 'Receipt'}>
      <ThemedText themeColor="textSecondary">
        {r.purchasedOn ?? ''} {r.totalMinor !== null && r.currency ? `· ${formatMoney(r.totalMinor, r.currency)}` : ''}
      </ThemedText>
      {r.status === 'failed' && (
        <ThemedText>
          {r.failureReason === 'not_a_receipt'
            ? 'This photo does not look like a receipt.'
            : 'Reading failed on our side. The scan was refunded.'}
        </ThemedText>
      )}
      {r.reviewReasons.length > 0 && (
        <Card style={{ borderWidth: 1, borderColor: '#E8590C' }}>
          <ThemedText type="smallBold">Please check</ThemedText>
          {r.reviewReasons.map((x) => (
            <ThemedText key={x} type="small">
              {REASON[x] ?? x}
            </ThemedText>
          ))}
        </Card>
      )}
      <Card>
        {r.lines.map((l, i) => (
          <View key={`${l.name}-${i}`} style={styles.line}>
            <View style={{ flex: 1 }}>
              <ThemedText numberOfLines={2}>
                {l.quantity !== 1 ? `${l.quantity} × ` : ''}
                {l.name}
              </ThemedText>
              <Pressable accessibilityRole="button" onPress={() => recategorize(i)} accessibilityLabel={`Change category of ${l.name}`}>
                <ThemedText type="small" style={{ color: CATEGORY_COLOR[l.category] }}>
                  {CATEGORY_LABEL[l.category]} (tap to change)
                </ThemedText>
              </Pressable>
            </View>
            <ThemedText type="smallBold">{r.currency ? formatMoney(l.totalMinor, r.currency) : l.totalMinor}</ThemedText>
          </View>
        ))}
        {r.taxMinor ? (
          <View style={styles.line}>
            <ThemedText style={{ flex: 1 }} themeColor="textSecondary">
              Tax
            </ThemedText>
            <ThemedText themeColor="textSecondary">{formatMoney(r.taxMinor, r.currency ?? 'EUR')}</ThemedText>
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({ line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 6 } });
