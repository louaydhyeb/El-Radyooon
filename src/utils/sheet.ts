import { Platform } from 'react-native';

const IOS_DISMISS_MS = 450;

/** iOS silently drops a modal or share sheet presented while another modal is still dismissing. */
export function afterSheetCloses(action: () => void) {
  if (Platform.OS === 'ios') {
    setTimeout(action, IOS_DISMISS_MS);
    return;
  }
  action();
}
