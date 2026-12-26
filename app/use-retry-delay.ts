"use client";

import {useEffect, useState} from "react";
import type {RetryLater} from "./game-request";

export function useRetryDelay() {
  const [retry, waitForRetry] = useState<RetryLater>();
  useEffect(() => {
    if (!retry) return;
    const timer = window.setTimeout(() => waitForRetry(undefined), Math.max(0, retry.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retry]);
  return {retry, waiting: Boolean(retry), waitForRetry};
}
