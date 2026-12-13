"use client";

import { useEffect, useState } from "react";

// True after the first render in the browser. Lists built from the browser's
// own country and time zone names wait for it, since the server's can differ.
export function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}
