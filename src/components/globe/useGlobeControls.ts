import { useCallback, useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { shortestLng } from '../../utils/globe';
import { globeRadius, type GlobeView } from './GlobeCanvas';

const MAX_LAT = 78;
const MIN_ZOOM = 1;
const MAX_ZOOM = 7;
const DECELERATION = 0.9965;
const DEGREES = 180 / Math.PI;
const MOVE_REPORT_MS = 90;

type LatLng = { lat: number; lng: number };

function clamp(value: number, min: number, max: number) {
  'worklet';
  return Math.min(max, Math.max(min, value));
}

/** Where the globe points. Kept apart from the gesture so its callbacks can call `flyTo`. */
export function useGlobeView(start: LatLng) {
  const lat = useSharedValue(start.lat);
  const lng = useSharedValue(start.lng);
  const zoom = useSharedValue(1);
  const view: GlobeView = useMemo(() => ({ lat, lng, zoom }), [lat, lng, zoom]);

  const flyTo = useCallback(
    (to: LatLng, duration: number) => {
      const timing = { duration, easing: Easing.inOut(Easing.cubic) };
      lat.set(withTiming(clamp(to.lat, -MAX_LAT, MAX_LAT), timing));
      lng.set(withTiming(shortestLng(lng.get(), to.lng), timing));
    },
    [lat, lng],
  );

  return { view, flyTo };
}

type Options = {
  view: GlobeView;
  width: number;
  height: number;
  zoomable?: boolean;
  /** A finger took hold of the globe. */
  onGrab: () => void;
  /** The globe is turning under the finger or on its own momentum. */
  onMove: (lat: number, lng: number) => void;
  /** The globe stopped turning after being released. */
  onRest: (lat: number, lng: number) => void;
};

/** The callbacks must be stable, or the gesture is rebuilt on every render. */
export function useGlobeGesture({
  view,
  width,
  height,
  zoomable = true,
  onGrab,
  onMove,
  onRest,
}: Options) {
  const { lat, lng, zoom } = view;
  const pinchStart = useSharedValue(1);
  const panning = useSharedValue(false);
  const coasting = useSharedValue(false);
  const reportedAt = useSharedValue(0);

  useAnimatedReaction(
    () => [lat.get(), lng.get()] as const,
    (point) => {
      const now = Date.now();
      if ((panning.get() || coasting.get()) && now - reportedAt.get() > MOVE_REPORT_MS) {
        reportedAt.set(now);
        scheduleOnRN(onMove, point[0], point[1]);
      }
    },
    [onMove],
  );

  return useMemo(() => {
    const degreesPerPoint = () => {
      'worklet';
      return DEGREES / globeRadius(width, height, zoom.get());
    };
    // Near the poles a swipe covers more longitude; cap it so the globe never whirls.
    const lngScale = () => {
      'worklet';
      return 1 / Math.max(0.4, Math.cos(lat.get() / DEGREES));
    };

    const pan = Gesture.Pan()
      .minDistance(2)
      .onStart(() => {
        panning.set(true);
        cancelAnimation(lat);
        cancelAnimation(lng);
        coasting.set(false);
        scheduleOnRN(onGrab);
      })
      .onChange((event) => {
        const step = degreesPerPoint();
        lng.set(lng.get() - event.changeX * step * lngScale());
        lat.set(clamp(lat.get() + event.changeY * step, -MAX_LAT, MAX_LAT));
      })
      .onEnd((event) => {
        panning.set(false);
        coasting.set(true);
        const step = degreesPerPoint();
        let moving = 2;
        const stopped = (finished?: boolean) => {
          'worklet';
          moving -= 1;
          if (finished && moving === 0) {
            coasting.set(false);
            scheduleOnRN(onRest, lat.get(), lng.get());
          }
        };
        lng.set(
          withDecay(
            { velocity: -event.velocityX * step * lngScale(), deceleration: DECELERATION },
            stopped,
          ),
        );
        lat.set(
          withDecay(
            {
              velocity: event.velocityY * step,
              deceleration: DECELERATION,
              clamp: [-MAX_LAT, MAX_LAT],
            },
            stopped,
          ),
        );
      });

    const pinch = Gesture.Pinch()
      .enabled(zoomable)
      .onStart(() => {
        pinchStart.set(zoom.get());
      })
      .onUpdate((event) => {
        zoom.set(clamp(pinchStart.get() * event.scale, MIN_ZOOM, MAX_ZOOM));
      });

    return Gesture.Simultaneous(pan, pinch);
  }, [coasting, height, lat, lng, onGrab, onRest, panning, pinchStart, width, zoom, zoomable]);
}
