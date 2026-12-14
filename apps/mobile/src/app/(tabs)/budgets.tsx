import { CATEGORIES, parseAmount } from '@receipts/core';
import * as Crypto from 'expo-crypto';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useServices } from '@/data/services';
import { useTheme } from '@/hooks/use-theme';
import { CATEGORY_LABEL } from '@/lib/format';

export default function BudgetsScreen() {
  const { budgets, saveBudget } = useServices();
  const t = useTheme();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const currency = budgets[0]?.currency ?? 'EUR';

  const save = async (category: (typeof CATEGORIES)[number]) => {
    const raw = drafts[category];
    if (raw === undefined) return;
    const existing = budgets.find((b) => b.category === category);
    const limitMinor = raw.trim() === '' ? 0 : parseAmount(raw);
    await saveBudget({
      id: existing?.id ?? Crypto.randomUUID(),
      category,
      limitMinor,
      currency,
      updatedAt: Date.now(),
      deleted: limitMinor === 0,
    });
  };

  return (
    <Screen title="Monthly budgets">
      <ThemedText type="small" themeColor="textSecondary">
        Amounts in {currency}. Leave empty for no budget. Saved on this phone first, synced when online.
      </ThemedText>
      <Card>
        {CATEGORIES.map((c) => {
          const b = budgets.find((x) => x.category === c);
          return (
            <View key={c} style={styles.row}>
              <ThemedText style={{ flex: 1 }}>{CATEGORY_LABEL[c]}</ThemedText>
              <TextInput
                accessibilityLabel={`${CATEGORY_LABEL[c]} budget`}
                keyboardType="decimal-pad"
                placeholder="none"
                placeholderTextColor={t.textSecondary}
                defaultValue={b ? (b.limitMinor / 100).toFixed(2) : ''}
                onChangeText={(v) => setDrafts((d) => ({ ...d, [c]: v }))}
                onBlur={() => save(c)}
                onSubmitEditing={() => save(c)}
                style={[styles.input, { color: t.text, borderColor: t.backgroundSelected }]}
              />
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  input: { width: 110, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, textAlign: 'right' },
});
