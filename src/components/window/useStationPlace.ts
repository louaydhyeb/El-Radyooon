import { useEffect, useMemo, useState } from 'react';
import { findPlace, knownPlace, type StationPlace } from '../../services/stationPlace';
import type { RadioStation } from '../../types/radio';

/** Where a station is. Starts with what the app knows, then improves if the directory knows more. */
export function useStationPlace(station: RadioStation | null): StationPlace | null {
  const known = useMemo(() => (station ? knownPlace(station) : null), [station]);
  const [found, setFound] = useState<{ uuid: string; place: StationPlace | null } | null>(null);

  useEffect(() => {
    if (!station) {
      return;
    }
    let current = true;
    findPlace(station)
      .then((place) => {
        if (current) {
          setFound({ uuid: station.stationuuid, place });
        }
      })
      // Offline: the country is enough.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [station]);

  return found && found.uuid === station?.stationuuid ? found.place : known;
}
