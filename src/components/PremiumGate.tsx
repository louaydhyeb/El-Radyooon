import { type ReactNode, useEffect, useState } from 'react';
import { canOpen, usePremiumStore, type PremiumFeature } from '../store/premiumStore';
import { PaywallScreen } from '../screens/PaywallScreen';

type Props = {
  feature: PremiumFeature;
  children: ReactNode;
};

/**
 * Shows the paywall in place of a Premium screen, which isn't mounted until it is unlocked. Once
 * open it stays so until the user leaves, even if the trial ends meanwhile.
 */
export function PremiumGate({ feature, children }: Props) {
  const [open, setOpen] = useState(() => canOpen(feature));

  useEffect(() => {
    if (open) {
      return;
    }
    return usePremiumStore.subscribe(() => {
      if (canOpen(feature)) {
        setOpen(true);
      }
    });
  }, [feature, open]);

  return open ? children : <PaywallScreen feature={feature} />;
}
