import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PieChart } from 'react-native-gifted-charts';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { monthOverview } from '@/data/overview';
import { useServices } from '@/data/services';
import { CATEGORY_COLOR, CATEGORY_LABEL, formatMoney } from '@/lib/format';

export default function OverviewScreen() {
  const { receipts, budgets, refresh, usage, online, pendingUploads } = useServices();
  const [refreshing, setRefreshing] = useState(false);
  const o = useMemo(() => monthOverview(receipts, budgets, new Date()), [receipts, budgets]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refresh();
    setRefreshing(false);
  };

  return (
    <Screen title="This month" onRefresh={onRefresh} refreshing={refreshing}>
      {!online && <ThemedText themeColor="textSecondary">Offline. Showing saved data; changes sync later.</ThemedText>}

      <Card>
        <ThemedText themeColor="textSecondary">Spent in {o.month}</ThemedText>
        <ThemedText type="subtitle" testID="month-total">
          {formatMoney(o.totalMinor, o.currency)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {o.receiptCount} {o.receiptCount === 1 ? 'receipt' : 'receipts'}
          {o.needsReview ? ` · ${o.needsReview} to check` : ''}
          {pendingUploads ? ` · ${pendingUploads} uploading` : ''}
        </ThemedText>
      </Card>

      {o.byCategory.length > 0 && (
        <Card style={{ alignItems: 'center' }}>
          <PieChart
            donut
            radius={90}
            innerRadius={58}
            data={o.byCategory.map((c) => ({ value: c.spentMinor, color: CATEGORY_COLOR[c.category] ?? '#868E96' }))}
            centerLabelComponent={() => (
              <ThemedText type="smallBold">
                {o.byCategory.length} {o.byCategory.length === 1 ? 'category' : 'categories'}
              </ThemedText>
            )}
          />
          <View style={styles.legend}>
            {o.byCategory.map((c) => (
              <View key={c.category} style={styles.legendRow}>
                <View style={[styles.dot, { backgroundColor: CATEGORY_COLOR[c.category] }]} />
                <ThemedText type="small" style={{ flex: 1 }}>
                  {CATEGORY_LABEL[c.category]}
                </ThemedText>
                <ThemedText type="smallBold">{formatMoney(c.spentMinor, o.currency)}</ThemedText>
              </View>
            ))}
          </View>
        </Card>
      )}

      <ThemedText type="smallBold">Budgets</ThemedText>
      {o.budgets.length === 0 && (
        <Link href="/budgets" asChild>
          <Pressable>
            <ThemedText type="linkPrimary">Set a monthly budget per category</ThemedText>
          </Pressable>
        </Link>
      )}
      {o.budgets.map((b) => (
        <Card key={b.category} style={{ gap: Spacing.one }}>
          <View style={styles.row}>
            <ThemedText style={{ flex: 1 }}>{CATEGORY_LABEL[b.category]}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {formatMoney(b.spentMinor, o.currency)} of {formatMoney(b.limitMinor, o.currency)}
            </ThemedText>
          </View>
          <Progress value={b.spentMinor / Math.max(1, b.limitMinor)} state={b.state} />
          {b.state !== 'ok' && (
            <ThemedText type="small" themeColor="textSecondary">
              {b.state === 'over' ? 'Over budget' : `On pace for ${formatMoney(b.projectedMinor, o.currency)}`}
            </ThemedText>
          )}
        </Card>
      ))}

      <Link href="/settings" asChild>
        <Pressable accessibilityRole="link">
          <ThemedText type="linkPrimary">Settings and updates</ThemedText>
        </Pressable>
      </Link>

      {usage && (
        <Link href={usage.plan === 'free' ? '/paywall' : '/settings'} asChild>
          <Pressable>
            <ThemedText type="small" themeColor="textSecondary">
              {usage.plan === 'pro' ? 'Pro' : 'Free'} · {usage.scansUsed} of {usage.scansLimit} scans used this month
            </ThemedText>
          </Pressable>
        </Link>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  legend: { alignSelf: 'stretch', gap: Spacing.one, marginTop: Spacing.two },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  dot: { width: 10, height: 10, borderRadius: 5 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
