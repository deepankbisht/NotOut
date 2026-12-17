"use client";

import {useEffect, useState} from "react";

export function Countdown({until}: {until: number | undefined}) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    if (until === undefined) return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((until - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const pad = (value: number) => String(value).padStart(2, "0");
  const seconds = remaining ?? 0;
  return <span className="countdown-value">{remaining === null ? "—" :
    `${pad(Math.floor(seconds / 3600))}h ${pad(Math.floor(seconds / 60) % 60)}m ${pad(seconds % 60)}s`}</span>;
}
