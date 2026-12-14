# 5. RevenueCat for subscriptions, EAS Update for OTA, Sentry for crashes

Date: 2026-12-14. Status: accepted.

## Decision

- **RevenueCat** handles App Store and Play billing and shows its hosted paywall (`react-native-purchases-ui`). The app identifies with the API user id, so RevenueCat's webhook can tell the server who paid. The server is the source of truth for the plan: webhook events are stored by id first (a redelivery is a no-op), INITIAL_PURCHASE / RENEWAL / UNCANCELLATION grant Pro until expiry, EXPIRATION drops to free, CANCELLATION keeps access until expiry.
- **EAS Build and EAS Update:** `runtimeVersion` follows the app version; JS-only changes ship over the air to a channel (`development`, `preview`, `production`). A GitHub workflow publishes to `preview` on every push to main when `EXPO_TOKEN` is set. Settings shows the channel and update id and can check for an update.
- **Sentry** (`@sentry/react-native`, Expo plugin) when a DSN is set: release = update id, environment = channel, no personal data.

## Without accounts

All three are optional at runtime: no RevenueCat key means no purchases (the server still enforces the free plan), no DSN means no crash reports, development builds skip updates. The app and its tests run with none of them.
