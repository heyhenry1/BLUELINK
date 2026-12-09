import { useMemo } from 'react';
import { createRememberedScrollRef } from '../services/scrollMemory';

export function useRememberedScroll(key: string) {
  return useMemo(() => createRememberedScrollRef(key), [key]);
}
