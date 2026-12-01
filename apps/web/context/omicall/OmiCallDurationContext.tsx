'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import type { CallState } from './types';

const OmiCallDurationContext = createContext<number>(0);

export function OmiCallDurationProvider({
  callState,
  onCommitDuration,
  durationRef,
  children,
}: {
  callState: CallState;
  onCommitDuration: (durationSec: number) => void;
  durationRef: React.MutableRefObject<number>;
  children: React.ReactNode;
}) {
  const [liveDuration, setLiveDuration] = useState(0);

  useEffect(() => {
    if (callState === 'connected') {
      const timer = setInterval(() => {
        setLiveDuration((prev) => {
          const next = prev + 1;
          durationRef.current = next;
          return next;
        });
      }, 1000);
      return () => clearInterval(timer);
    }

    if (callState === 'idle') {
      durationRef.current = 0;
      setLiveDuration(0);
      onCommitDuration(0);
    } else if (durationRef.current > 0) {
      onCommitDuration(durationRef.current);
    }
    return undefined;
  }, [callState, durationRef, onCommitDuration]);

  return <OmiCallDurationContext.Provider value={liveDuration}>{children}</OmiCallDurationContext.Provider>;
}

export function useOmiCallDuration() {
  return useContext(OmiCallDurationContext);
}
