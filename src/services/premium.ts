import { Alert, AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import {
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap';
import { t } from '../i18n';
import { navigationRef } from '../navigation/navigationRef';
import { useSettingsStore } from '../store/settingsStore';
import { enterFeature, usePremiumStore, type PremiumFeature } from '../store/premiumStore';

/** The one-time product to create in Play Console, under Monetize > Products > In-app products. */
export const PREMIUM_SKU = 'premium';

/** Missing in Expo Go and outside Android: nothing is sold there. */
const billingAvailable =
  Platform.OS === 'android' && requireOptionalNativeModule('ExpoIap') != null;

type PurchaseError = Parameters<Parameters<typeof purchaseErrorListener>[0]>[0];

let connection: Promise<boolean> | null = null;

/** Connects once; a failure (no Play Store, no network) is retried on the next call. */
function connect(): Promise<boolean> {
  if (!billingAvailable) {
    return Promise.resolve(false);
  }
  connection ??= initConnection().then(
    () => true,
    () => {
      connection = null;
      return false;
    },
  );
  return connection;
}

function isPremium(purchase: Purchase): boolean {
  return purchase.productId === PREMIUM_SKU;
}

/** Google refunds a purchase that isn't acknowledged within 3 days. */
async function acknowledge(purchase: Purchase) {
  if ('isAcknowledgedAndroid' in purchase && purchase.isAcknowledgedAndroid) {
    return;
  }
  try {
    await finishTransaction({ purchase, isConsumable: false });
  } catch {
    // Done again on the next launch.
  }
}

/** What Google Play says must not be overwritten by the saved state loading after it. */
function premiumHydrated(): Promise<void> {
  if (usePremiumStore.persist.hasHydrated()) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const unsubscribe = usePremiumStore.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}

/** Reads what Google Play holds. A purchase that's gone (refunded) closes the features again. */
async function refreshOwnership(): Promise<boolean> {
  await premiumHydrated();
  if (!(await connect())) {
    return false;
  }
  try {
    const purchases = (await getAvailablePurchases()).filter(isPremium);
    const bought = purchases.find((p) => p.purchaseState === 'purchased');
    usePremiumStore.setState({
      owned: bought != null,
      pending: bought == null && purchases.some((p) => p.purchaseState === 'pending'),
    });
    if (bought) {
      await acknowledge(bought);
    }
    return true;
  } catch {
    return false;
  }
}

async function refreshPrice() {
  if (!(await connect())) {
    return;
  }
  try {
    const products = await fetchProducts({ skus: [PREMIUM_SKU], type: 'in-app' });
    const product = products?.find((p) => p.id === PREMIUM_SKU);
    if (product) {
      usePremiumStore.setState({ price: product.displayPrice });
    }
  } catch {
    // The screen shows no price and the store gives it in its own panel.
  }
}

function onPurchase(purchase: Purchase) {
  if (!isPremium(purchase)) {
    return;
  }
  if (purchase.purchaseState === 'purchased') {
    usePremiumStore.setState({ owned: true, pending: false, busy: false });
    void acknowledge(purchase);
  } else if (purchase.purchaseState === 'pending') {
    usePremiumStore.setState({ pending: true, busy: false });
  }
}

function onPurchaseError(error: PurchaseError) {
  usePremiumStore.setState({ busy: false });
  if (error.code === ErrorCode.UserCancelled) {
    return;
  }
  if (error.code === ErrorCode.AlreadyOwned) {
    void refreshOwnership();
    return;
  }
  Alert.alert(t('premium.failedTitle'), t('premium.failedBody'));
}

export async function buyPremium() {
  usePremiumStore.setState({ busy: true });
  if (!(await connect())) {
    usePremiumStore.setState({ busy: false });
    Alert.alert(t('premium.unavailableTitle'), t('premium.unavailableBody'));
    return;
  }
  try {
    // The outcome arrives through the listeners.
    await requestPurchase({ request: { google: { skus: [PREMIUM_SKU] } }, type: 'in-app' });
  } catch (error) {
    onPurchaseError(error as PurchaseError);
  }
}

/** For a new phone or a reinstall. Tells the user what was found. */
export async function restorePremium() {
  usePremiumStore.setState({ busy: true });
  let found = false;
  if (await connect()) {
    try {
      await restorePurchases();
    } catch {
      // getAvailablePurchases below says what there is.
    }
    found = (await refreshOwnership()) && usePremiumStore.getState().owned;
  }
  usePremiumStore.setState({ busy: false });
  if (!found) {
    Alert.alert(t('premium.restoreNoneTitle'), t('premium.restoreNoneBody'));
  }
}

/** Opens a premium screen, or the screen that sells it once the free openings are used. */
export function openPremiumFeature(feature: PremiumFeature) {
  if (!navigationRef.isReady()) {
    return;
  }
  if (enterFeature(feature)) {
    navigationRef.navigate(feature);
  } else {
    navigationRef.navigate('Premium', { feature });
  }
}

/**
 * People who had the app before El Radyooon+ keep everything. They are the ones who already went
 * through the tutorial when this version first starts.
 */
function decideGrandfathering() {
  const settingsReady = useSettingsStore.persist.hasHydrated();
  const premiumReady = usePremiumStore.persist.hasHydrated();
  if (settingsReady && premiumReady && usePremiumStore.getState().grandfathered === null) {
    usePremiumStore.setState({ grandfathered: useSettingsStore.getState().welcomeSeen });
  }
}

export function startPremium(): () => void {
  const unsubscribeSettings = useSettingsStore.persist.onFinishHydration(decideGrandfathering);
  const unsubscribePremium = usePremiumStore.persist.onFinishHydration(decideGrandfathering);
  decideGrandfathering();

  if (!billingAvailable) {
    return () => {
      unsubscribeSettings();
      unsubscribePremium();
    };
  }

  const updated = purchaseUpdatedListener(onPurchase);
  const failed = purchaseErrorListener(onPurchaseError);
  // A pending payment can clear, or a refund come through, while the app is away.
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void refreshOwnership();
    }
  });
  void refreshOwnership();
  void refreshPrice();

  return () => {
    unsubscribeSettings();
    unsubscribePremium();
    updated.remove();
    failed.remove();
    appState.remove();
  };
}
