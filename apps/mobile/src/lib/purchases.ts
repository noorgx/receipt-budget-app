import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL } from 'react-native-purchases';
import { config } from './config';

let configured = false;

/**
 * RevenueCat with the API user id as appUserID, so the server webhook and the
 * app agree on who paid. Without keys (local, web, tests) purchases are off and
 * the server stays the source of truth for the plan.
 */
export const initPurchases = async (appUserId: string): Promise<boolean> => {
  const apiKey = Platform.select({ ios: config.revenueCatIosKey, android: config.revenueCatAndroidKey }) ?? '';
  if (!apiKey || Platform.OS === 'web') return false;
  if (!configured) {
    if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.WARN);
    Purchases.configure({ apiKey, appUserID: appUserId });
    configured = true;
  }
  return true;
};

export const purchasesEnabled = () => configured;

export const hasPro = async (): Promise<boolean> => {
  if (!configured) return false;
  const info = await Purchases.getCustomerInfo();
  return info.entitlements.active[config.proEntitlement] !== undefined;
};

export const restore = async (): Promise<boolean> => {
  if (!configured) return false;
  const info = await Purchases.restorePurchases();
  return info.entitlements.active[config.proEntitlement] !== undefined;
};
