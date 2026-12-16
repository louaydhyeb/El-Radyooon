import { Alert, AppState } from 'react-native';
import { appUpdate } from '../../modules/app-update/src';
import { t } from '../i18n';
import { navigationRef } from '../navigation/navigationRef';
import { useAlarmStore } from '../store/alarmStore';
import { useUpdateStore } from '../store/updateStore';

const HOUR_MS = 60 * 60 * 1000;
const REFUSED_MS = 7 * 24 * HOUR_MS;
/** Between two automatic offers, whatever came of the first. */
const OFFER_GAP_MS = 6 * HOUR_MS;
/** Lets the app settle after a launch or a change of screen before Google's panel covers it. */
const SETTLE_MS = 3000;

let versionCode = 0;
let offeredAt = 0;
let panelOpen = false;

/** The panel must not cover the tutorial, the globe, the player or a ringing alarm. */
function isGoodMoment(): boolean {
  const navigation = navigationRef.isReady() ? navigationRef.getRootState() : undefined;
  return (
    AppState.currentState === 'active' &&
    navigation?.routes[navigation.index].name === 'Tabs' &&
    useAlarmStore.getState().ringingId == null
  );
}

function shouldOffer(): boolean {
  const { status, refused } = useUpdateStore.getState();
  const now = Date.now();
  const recentlyRefused =
    refused?.versionCode === versionCode && Math.abs(now - refused.at) < REFUSED_MS;
  return (
    status === 'available' &&
    useUpdateStore.persist.hasHydrated() &&
    !recentlyRefused &&
    now - offeredAt > OFFER_GAP_MS &&
    isGoodMoment()
  );
}

async function check() {
  if (!appUpdate || panelOpen) {
    return;
  }
  try {
    const info = await appUpdate.check();
    versionCode = info.versionCode;
    useUpdateStore.setState({ status: info.status });
  } catch {
    // Not installed by the Play Store, or no connection: there is nothing to offer.
  }
}

async function openPanel(): Promise<'accepted' | 'refused' | 'failed'> {
  if (!appUpdate || panelOpen) {
    return 'failed';
  }
  panelOpen = true;
  offeredAt = Date.now();
  try {
    const answer = await appUpdate.start();
    if (answer === 'refused') {
      useUpdateStore.setState({ refused: { versionCode, at: Date.now() } });
    } else if (answer === 'accepted' && useUpdateStore.getState().status === 'available') {
      useUpdateStore.setState({ status: 'downloading', progress: 0 });
    }
    return answer;
  } catch {
    return 'failed';
  } finally {
    panelOpen = false;
  }
}

function showFailure() {
  Alert.alert(t('update.failedTitle'), t('update.failedBody'));
}

/** Asked for in Settings, so a past refusal doesn't count and a failure is worth telling. */
export async function requestUpdate() {
  if ((await openPanel()) === 'failed') {
    showFailure();
  }
}

export async function restartToUpdate() {
  try {
    await appUpdate?.complete();
  } catch {
    showFailure();
    void check();
  }
}

export function startAppUpdates(): () => void {
  if (!appUpdate) {
    return () => undefined;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const offerSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (shouldOffer()) {
        void openPanel();
      }
    }, SETTLE_MS);
  };
  const checkThenOffer = () => void check().then(offerSoon);

  const progress = appUpdate.addListener('onStatus', (event) => {
    useUpdateStore.setState({
      // A failed download can be started again from Settings.
      status: event.status === 'failed' ? 'available' : event.status,
      progress: event.progress,
    });
  });
  // A download that ended while the app was away is only found by checking again.
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      checkThenOffer();
    }
  });
  const unsubscribeNavigation = navigationRef.addListener('state', offerSoon);
  checkThenOffer();

  return () => {
    clearTimeout(timer);
    progress.remove();
    appState.remove();
    unsubscribeNavigation();
  };
}
