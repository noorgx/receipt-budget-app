import * as Sentry from '@sentry/react-native';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { useColorScheme } from 'react-native';
import { ServicesProvider } from '@/data/services';
import { initTelemetry } from '@/lib/telemetry';

SplashScreen.preventAutoHideAsync();
const telemetry = initTelemetry();

function RootLayout() {
  const colorScheme = useColorScheme();
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <ServicesProvider>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="receipt/[id]" options={{ title: 'Receipt' }} />
          <Stack.Screen name="paywall" options={{ presentation: 'modal', title: 'Go Pro' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        </Stack>
      </ServicesProvider>
    </ThemeProvider>
  );
}

export default telemetry ? Sentry.wrap(RootLayout) : RootLayout;
