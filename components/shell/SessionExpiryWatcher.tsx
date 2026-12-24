"use client";

import { useEffect } from "react";
import { BASE_PATH } from "@/lib/basePath";

const WRAPPED = Symbol.for("shs.sessionExpiryWatcher");

/** Sends the browser to the login page when the sign-in expires while a page
 *  is open: any same-origin app API call answered 401 (middleware's
 *  "Not signed in") triggers one redirect, with a callbackUrl back here.
 *  Auth.js's own endpoints are left alone, and the response still reaches the
 *  caller. Renders nothing. */
export function SessionExpiryWatcher() {
  useEffect(() => {
    const current = window.fetch as typeof window.fetch & { [WRAPPED]?: true };
    if (current[WRAPPED]) return;

    const original = window.fetch;
    const apiPrefix = `${window.location.origin}${BASE_PATH}/api/`;
    const authPrefix = `${apiPrefix}auth/`;
    let redirecting = false;

    const wrapped = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const res = await original(input, init);
      if (res.status === 401 && !redirecting) {
        const raw =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const url = new URL(raw, window.location.href).href;
        if (url.startsWith(apiPrefix) && !url.startsWith(authPrefix)) {
          redirecting = true;
          const back = window.location.pathname.startsWith(`${BASE_PATH}/`)
            ? window.location.pathname.slice(BASE_PATH.length)
            : window.location.pathname;
          window.location.assign(
            `${BASE_PATH}/login?callbackUrl=${encodeURIComponent(back + window.location.search)}`,
          );
        }
      }
      return res;
    }) as typeof window.fetch & { [WRAPPED]?: true };
    wrapped[WRAPPED] = true;

    window.fetch = wrapped;
    return () => {
      if (window.fetch === wrapped) window.fetch = original;
    };
  }, []);

  return null;
}
