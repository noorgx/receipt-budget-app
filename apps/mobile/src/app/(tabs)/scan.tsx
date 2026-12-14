import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Spacing } from '@/constants/theme';
import { useServices } from '@/data/services';
import { captureError } from '@/lib/telemetry';

/**
 * Shrink to 1600 px on the long side, JPEG 0.7: readable for the model, ~300 KB
 * to upload. The file is kept on the device until the server has it.
 */
const prepare = async (uri: string): Promise<string> => {
  const out = await manipulateAsync(uri, [{ resize: { width: 1600 } }], { compress: 0.7, format: SaveFormat.JPEG });
  if (Platform.OS === 'web') return out.uri;
  const dir = new Directory(Paths.document, 'pending');
  if (!dir.exists) dir.create();
  const dest = new File(dir, `${Crypto.randomUUID()}.jpg`);
  new File(out.uri).copy(dest);
  return dest.uri;
};

export default function ScanScreen() {
  const { uploads, refresh, usage } = useServices();
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const add = async (uri: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const file = await prepare(uri);
      await uploads.enqueue(file, Crypto.randomUUID());
      const res = await uploads.drain();
      await refresh();
      if (res.quotaExceeded) router.push('/paywall');
      else setMessage(res.uploaded ? 'Uploaded. Reading the receipt...' : 'Saved. It uploads when you are online.');
    } catch (err) {
      captureError(err, { where: 'scan' });
      setMessage('Could not save the photo. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const shoot = async () => {
    const photo = await camera.current?.takePictureAsync({ quality: 0.9, skipProcessing: false });
    if (photo) await add(photo.uri);
  };

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
    if (!res.canceled && res.assets[0]) await add(res.assets[0].uri);
  };

  const left = usage ? usage.scansLimit - usage.scansUsed : null;

  return (
    <Screen title="Scan a receipt">
      {left !== null && (
        <ThemedText type="small" themeColor="textSecondary">
          {left} scans left this month
        </ThemedText>
      )}
      {Platform.OS !== 'web' && permission?.granted ? (
        <View style={styles.cameraWrap}>
          <CameraView ref={camera} style={styles.camera} facing="back" />
        </View>
      ) : Platform.OS !== 'web' ? (
        <Card>
          <ThemedText>Allow the camera to photograph receipts.</ThemedText>
          <Pressable accessibilityRole="button" style={styles.button} onPress={requestPermission}>
            <ThemedText style={styles.buttonText}>Allow camera</ThemedText>
          </Pressable>
        </Card>
      ) : null}

      <View style={styles.actions}>
        {Platform.OS !== 'web' && permission?.granted && (
          <Pressable
            accessibilityRole="button"
            style={[styles.button, styles.primary]}
            onPress={shoot}
            disabled={busy}
            accessibilityLabel="Take photo"
          >
            <ThemedText style={styles.buttonText}>Take photo</ThemedText>
          </Pressable>
        )}
        <Pressable accessibilityRole="button" style={styles.button} onPress={pick} disabled={busy} accessibilityLabel="Choose from photos">
          <ThemedText style={styles.buttonText}>Choose from photos</ThemedText>
        </Pressable>
      </View>
      {busy && <ActivityIndicator />}
      {message && <ThemedText>{message}</ThemedText>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cameraWrap: { borderRadius: 16, overflow: 'hidden', aspectRatio: 3 / 4 },
  camera: { flex: 1 },
  actions: { flexDirection: 'row', gap: Spacing.two, flexWrap: 'wrap' },
  button: { paddingVertical: 12, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#495057' },
  primary: { backgroundColor: '#1971C2' },
  buttonText: { color: '#fff', fontWeight: '600' },
});
