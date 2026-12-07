import { useEffect, useState } from 'react';

export function useSlowLoading(isLoading: boolean, delayMs = 3500): boolean {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setIsSlow(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setIsSlow(true);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [isLoading, delayMs]);

  return isSlow;
}
