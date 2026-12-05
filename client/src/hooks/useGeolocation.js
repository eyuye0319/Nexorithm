// One-shot, permission-based location capture. Never uses watchPosition (no continuous tracking).
import { useCallback, useState } from 'react';

export function useGeolocation() {
  const [state, setState] = useState({ status: 'idle', coords: null });
  const request = useCallback(() => {
    if (!('geolocation' in navigator)) { setState({ status: 'unsupported', coords: null }); return; }
    setState({ status: 'pending', coords: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => setState({
        status: 'granted',
        coords: {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          accuracy: Math.round(pos.coords.accuracy),
        },
      }),
      (err) => setState({ status: err.code === 1 ? 'denied' : 'unavailable', coords: null }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }, []);
  const clear = useCallback(() => setState({ status: 'idle', coords: null }), []);
  return { ...state, request, clear };
}
