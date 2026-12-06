"use client";

import { useCallback, useSyncExternalStore } from "react";
import { consentFromCookieString, type ConsentChoice } from "@/lib/consent";

/** Fired on `window` whenever the choice changes, and to ask the banner to open again. */
export const CONSENT_CHANGED_EVENT = "scentai:consent-changed";
export const OPEN_CONSENT_EVENT = "scentai:open-consent";

/** "pending" = not chosen yet, "loading" = on the server / before the browser has been read. */
export type ConsentState = ConsentChoice | "pending" | "loading";

function subscribe(onChange: () => void) {
  window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
  return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
}

const read = (): ConsentState => consentFromCookieString(document.cookie) ?? "pending";

/**
 * The visitor's cookie choice, read from the consent cookie. During server rendering it is
 * "loading", so the page never flashes a banner for someone who already chose.
 */
export function useConsent() {
  const state = useSyncExternalStore<ConsentState>(subscribe, read, () => "loading");

  /** Save the choice on the server (declining also deletes the stored page views). */
  const choose = useCallback(async (choice: ConsentChoice): Promise<boolean> => {
    try {
      const res = await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      if (!res.ok) return false;
      window.dispatchEvent(new Event(CONSENT_CHANGED_EVENT));
      return true;
    } catch {
      return false;
    }
  }, []);

  return { state, choose };
}
