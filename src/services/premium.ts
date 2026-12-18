import { AppState } from 'react-native';
import type { Purchase } from 'expo-iap';
import { navigationRef } from '../navigation/navigationRef';
import { premiumSold, usePremiumStore } from '../store/premiumStore';

/** The one-time product of Play Console. */
const PRODUCT = 'premium';

// Loaded on demand: the library can't start where its native part is missing, as in Expo Go.
const loadIap = () => import('expo-iap');

let connected = false;
let connecting: Promise<void> | null = null;

async function connect() {
  if (connected) {
    return;
  }
  connecting ??= loadIap()
    .then((iap) => iap.initConnection())
    .then(() => {
      connected = true;
    })
    .finally(() => {
      connecting = null;
    });
  await connecting;
}

/** Runs something that needs the store. After a failure, the next call connects again. */
async function withStore<T>(work: (iap: Awaited<ReturnType<typeof loadIap>>) => Promise<T>) {
  try {
    await connect();
    return await work(await loadIap());
  } catch (error) {
    connected = false;
    throw error;
  }
}

async function loadPrice() {
  if (usePremiumStore.getState().price) {
    return;
  }
  const products = await withStore((iap) => iap.fetchProducts({ skus: [PRODUCT], type: 'in-app' }));
  const price = products?.find((product) => product.id === PRODUCT)?.displayPrice;
  if (price) {
    usePremiumStore.setState({ price });
  }
}

async function accept(purchases: Purchase[]) {
  const mine = purchases.filter((purchase) => purchase.productId === PRODUCT);
  const paid = mine.find((purchase) => purchase.purchaseState === 'purchased');
  if (!paid) {
    usePremiumStore.setState({ pending: mine.some((item) => item.purchaseState === 'pending') });
    return;
  }
  usePremiumStore.setState({ owned: true, pending: false });
  if (!('isAcknowledgedAndroid' in paid) || !paid.isAcknowledgedAndroid) {
    // Google refunds what isn't confirmed within three days. A failure is retried by `refresh`.
    await withStore((iap) => iap.finishTransaction({ purchase: paid, isConsumable: false }));
  }
}

/**
 * Asks Google what is owned. It throws when Google can't answer, and then nothing is locked: only
 * a real "not owned", after a refund for example, takes Premium away.
 */
async function refresh() {
  const purchases = await withStore((iap) => iap.getAvailablePurchases());
  const owned = purchases.some(
    (purchase) => purchase.productId === PRODUCT && purchase.purchaseState === 'purchased',
  );
  if (!owned) {
    usePremiumStore.setState({ owned: false });
  }
  await accept(purchases);
}

/** For the paywall, which needs the price even if the store couldn't be reached at launch. */
export function preparePaywall() {
  if (premiumSold) {
    loadPrice().catch(() => undefined);
  }
}

export async function buyPremium(): Promise<'owned' | 'pending' | 'cancelled' | 'failed'> {
  let failure: unknown;
  try {
    const result = await withStore((iap) =>
      iap.requestPurchase({ request: { google: { skus: [PRODUCT] } }, type: 'in-app' }),
    );
    await accept([result ?? []].flat());
  } catch (error) {
    failure = error;
  }
  // Already bought on another phone, or only the confirmation failed: the store knows best.
  if (failure && !usePremiumStore.getState().owned) {
    const { isUserCancelledError } = await loadIap();
    if (isUserCancelledError(failure)) {
      return 'cancelled';
    }
    await refresh().catch(() => undefined);
  }
  const { owned, pending } = usePremiumStore.getState();
  if (owned || pending) {
    return owned ? 'owned' : 'pending';
  }
  return failure ? 'failed' : 'cancelled';
}

export async function restorePremium(): Promise<'owned' | 'pending' | 'none' | 'failed'> {
  try {
    await refresh();
  } catch {
    if (!usePremiumStore.getState().owned) {
      return 'failed';
    }
  }
  const { owned, pending } = usePremiumStore.getState();
  return owned ? 'owned' : pending ? 'pending' : 'none';
}

export function startPremium(): () => void {
  if (!premiumSold) {
    return () => undefined;
  }
  let stopped = false;
  let removeListener: (() => void) | undefined;

  const check = () => {
    usePremiumStore.getState().noteDate();
    // Loading the saved state would otherwise overwrite the answer.
    if (usePremiumStore.persist.hasHydrated()) {
      refresh()
        .then(loadPrice)
        .catch(() => undefined);
    }
  };
  // A payment that took time can be completed while the app is open.
  void loadIap().then((iap) => {
    if (!stopped) {
      const listener = iap.purchaseUpdatedListener((purchase) => {
        accept([purchase]).catch(() => undefined);
      });
      removeListener = () => listener.remove();
    }
  });
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      check();
    }
  });
  const unsubscribeNavigation = navigationRef.addListener('state', () =>
    usePremiumStore.getState().noteDate(),
  );
  const unsubscribeLoaded = usePremiumStore.persist.onFinishHydration(check);
  check();

  return () => {
    stopped = true;
    removeListener?.();
    appState.remove();
    unsubscribeNavigation();
    unsubscribeLoaded();
  };
}
