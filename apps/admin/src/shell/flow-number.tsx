'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as numberFlow from '@number-flow/react';

// The library's one export is its default; a PascalCase name is what JSX needs.
const NumberFlow = numberFlow.default;

/**
 * A card figure that rolls (owner, 31 Dec 2026: picked NumberFlow for the number cards). The first
 * time the card comes into view the digits roll up from 0, like the old count-up; after that, a new
 * value rolls only the digits that change. The figure is the caller's, from the server; nothing is
 * worked out here.
 *
 * Under prefers-reduced-motion NumberFlow shows the value at once, with no roll. Digits stay Western
 * (1, 2, 3) in Arabic too, as the cards showed them before.
 */
export const FlowNumber = ({
  value,
  decimals = 0,
  suffix,
  prefix,
}: {
  readonly value: number;
  readonly decimals?: number;
  readonly suffix?: string;
  readonly prefix?: string;
}): ReactNode => {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [shown, setShown] = useState(value);
  const [seen, setSeen] = useState(false);

  // Roll up from 0 the first time the figure scrolls into view.
  useEffect(() => {
    const node = ref.current;
    if (node === null || seen) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setSeen(true);
      return undefined;
    }
    setShown(0);
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        requestAnimationFrame(() => setSeen(true));
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);

  useEffect(() => {
    if (seen) setShown(value);
  }, [seen, value]);

  return (
    <span ref={ref} className="inline-flex">
      <NumberFlow
        value={shown}
        animated={seen}
        locales="en-GB"
        format={{ minimumFractionDigits: decimals, maximumFractionDigits: decimals }}
        {...(prefix === undefined ? {} : { prefix })}
        {...(suffix === undefined ? {} : { suffix })}
      />
    </span>
  );
};
