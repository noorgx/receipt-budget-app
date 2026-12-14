import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet } from 'react-native';
import RevenueCatUI from 'react-native-purchases-ui';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { useServices } from '@/data/services';
import { purchasesEnabled, restore } from '@/lib/purchases';

/**
 * RevenueCat's hosted paywall (configured in the RevenueCat dashboard). After a
 * purchase the server learns about it through the webhook; the app refreshes usage.
 */
export default function Paywall() {
  const { refresh, uploads } = useServices();

  const done = async () => {
    await uploads.resumeParked();
    await refresh();
    router.back();
  };

  if (Platform.OS !== 'web' && purchasesEnabled()) {
    return <RevenueCatUI.Paywall onPurchaseCompleted={done} onRestoreCompleted={done} onDismiss={() => router.back()} />;
  }

  return (
    <Screen title="Pro">
      <Card>
        <ThemedText type="smallBold">Free: 10 scans a month</ThemedText>
        <ThemedText>Pro: up to 300 scans a month, budgets synced across devices.</ThemedText>
      </Card>
      <ThemedText themeColor="textSecondary">Purchases are not set up in this build (no RevenueCat key).</ThemedText>
      <Pressable
        accessibilityRole="button"
        style={styles.button}
        onPress={async () => {
          if (await restore()) await done();
        }}
      >
        <ThemedText style={{ color: '#fff' }}>Restore purchases</ThemedText>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({ button: { backgroundColor: '#1971C2', padding: 14, borderRadius: 12, alignItems: 'center' } });
