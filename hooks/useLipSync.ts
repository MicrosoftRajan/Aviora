'use client';

import { useRef, useCallback, useEffect } from 'react';

export type LipSyncData = {
  viseme: string;
  mouthOpen: number;
  mouthSmile: number;
  jawOpen: number;
  audioLevel: number;
};

const VISEMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'] as const;

export function useLipSync(volumeLevel: number, isSpeaking: boolean) {
  const lipSyncRef = useRef<LipSyncData>({
    viseme: 'X',
    mouthOpen: 0,
    mouthSmile: 0,
    jawOpen: 0,
    audioLevel: 0,
  });

  const smoothedLevelRef = useRef(0);
  const visemePhaseRef = useRef(0);
  const frameRef = useRef<number>();

  const updateLipSync = useCallback(() => {
    const targetLevel = isSpeaking ? Math.min(1, volumeLevel / 0.15) : 0;
    smoothedLevelRef.current += (targetLevel - smoothedLevelRef.current) * 0.25;

    let viseme: string = 'X';
    let mouthOpen = 0;
    let mouthSmile = 0;

    if (smoothedLevelRef.current > 0.01) {
      visemePhaseRef.current += 0.15;
      const phase = Math.sin(visemePhaseRef.current) * 0.5 + 0.5;
      const visemeIndex = Math.floor(phase * (VISEMES.length - 1));
      viseme = VISEMES[Math.min(visemeIndex, VISEMES.length - 2)];

      mouthOpen = Math.min(smoothedLevelRef.current * 2.5, 1);
      mouthSmile = smoothedLevelRef.current * 0.15;
    } else {
      visemePhaseRef.current *= 0.9;
    }

    lipSyncRef.current = {
      viseme,
      mouthOpen,
      mouthSmile,
      jawOpen: mouthOpen * 0.7,
      audioLevel: smoothedLevelRef.current,
    };

    frameRef.current = requestAnimationFrame(updateLipSync);
  }, [volumeLevel, isSpeaking]);

  useEffect(() => {
    frameRef.current = requestAnimationFrame(updateLipSync);
    return () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
    };
  }, [updateLipSync]);

  return lipSyncRef;
}
