import NetInfo from '@react-native-community/netinfo';
import type { BudgetRow, ReceiptDto } from '@receipts/contracts';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { config } from '@/lib/config';
import { initPurchases } from '@/lib/purchases';
import { ensureSession, installationId, token } from '@/lib/session';
import { captureError } from '@/lib/telemetry';
import { Api } from './api';
import { MemoryStore } from './memory-store';
import { SyncEngine } from './sync-engine';
import type { LocalStore } from './types';
import { UploadQueue } from './upload-queue';

type Usage = { plan: 'free' | 'pro'; scansUsed: number; scansLimit: number };

type Services = {
  ready: boolean;
  online: boolean;
  store: LocalStore;
  api: Api;
  uploads: UploadQueue;
  receipts: ReceiptDto[];
  budgets: BudgetRow[];
  pendingUploads: number;
  usage: Usage | null;
  refresh: () => Promise<void>;
  saveBudget: (row: BudgetRow) => Promise<void>;
};

const Ctx = createContext<Services | null>(null);

export const useServices = (): Services => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useServices outside ServicesProvider');
  return v;
};

const openStore = async (): Promise<LocalStore> => {
  if (Platform.OS === 'web') return new MemoryStore();
  const { SqliteStore } = await import('./sqlite-store');
  return SqliteStore.open();
};

/**
 * Photo URI to a multipart part. Native FormData streams {uri, name, type} from disk;
 * a browser needs a Blob (the URI is a blob: or data: URL there).
 */
const readFile = async (uri: string) =>
  Platform.OS === 'web' ? await (await fetch(uri)).blob() : { uri, name: 'receipt.jpg', type: 'image/jpeg' };

export function ServicesProvider({ children, storeOverride }: { children: ReactNode; storeOverride?: LocalStore }) {
  const api = useMemo(() => new Api(config.apiUrl, token), []);
  const [store, setStore] = useState<LocalStore | null>(storeOverride ?? null);
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [receipts, setReceipts] = useState<ReceiptDto[]>([]);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [usage, setUsage] = useState<Usage | null>(null);
  const engine = useRef<SyncEngine | null>(null);
  const uploads = useMemo(() => (store ? new UploadQueue(store, api, readFile) : null), [store, api]);

  const reload = useCallback(async (s: LocalStore) => {
    setReceipts(await s.listReceipts());
    setBudgets(await s.listBudgets());
    setPendingUploads((await s.listUploads()).length);
  }, []);

  const refresh = useCallback(async () => {
    if (!store || !uploads) return;
    try {
      await uploads.drain();
      await engine.current?.sync();
      const me = await api.me();
      setUsage({ plan: me.plan, scansUsed: me.scansUsed, scansLimit: me.scansLimit });
    } catch (err) {
      captureError(err, { where: 'refresh' });
    } finally {
      await reload(store);
    }
  }, [store, uploads, api, reload]);

  useEffect(() => {
    (async () => {
      try {
        const s = store ?? (await openStore());
        if (!store) setStore(s);
        await reload(s);
        const { userId } = await ensureSession(api);
        engine.current = new SyncEngine(s, api, await installationId());
        await initPurchases(userId);
      } catch (err) {
        captureError(err, { where: 'startup' }); // offline first run: the app still opens with local data
      } finally {
        setReady(true);
      }
    })();
  }, [api, store, reload]);

  // Sync when the network comes back and when the app returns to the foreground.
  useEffect(() => {
    if (!ready) return;
    void refresh();
    const unsubNet = NetInfo.addEventListener((s) => {
      const isOnline = s.isConnected !== false;
      setOnline(isOnline);
      if (isOnline) void refresh();
    });
    const sub = AppState.addEventListener('change', (st) => st === 'active' && void refresh());
    return () => {
      unsubNet();
      sub.remove();
    };
  }, [ready, refresh]);

  const saveBudget = useCallback(
    async (row: BudgetRow) => {
      if (!store) return;
      await store.markBudgetPending(row);
      await reload(store);
      void refresh();
    },
    [store, reload, refresh],
  );

  if (!store || !uploads) return null;
  return (
    <Ctx.Provider value={{ ready, online, store, api, uploads, receipts, budgets, pendingUploads, usage, refresh, saveBudget }}>
      {children}
    </Ctx.Provider>
  );
}
