import { StyleSheet, View } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

export const STATE_COLORS = { ok: '#2F9E44', at_risk: '#E8590C', over: '#E03131' } as const;

/** Spend bar: fill = spent / limit, capped at 100%. */
export function Progress({ value, state }: { value: number; state: keyof typeof STATE_COLORS }) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      style={[styles.track, { backgroundColor: t.backgroundSelected }]}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
    >
      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: STATE_COLORS[state] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
});
