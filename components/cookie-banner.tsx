"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { OPEN_CONSENT_EVENT, useConsent } from "@/lib/use-consent";

/**
 * Asks the visitor about analytics cookies. Accept and Decline look the same on purpose: one
 * must not be easier than the other. It shows until a choice is made, and again when the
 * visitor opens "Cookie settings" in the footer to change their mind.
 */
export function CookieBanner() {
  const { state, choose } = useConsent();
  const [reopened, setReopened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const open = () => setReopened(true);
    window.addEventListener(OPEN_CONSENT_EVENT, open);
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, open);
  }, []);

  if (state === "loading" || (state !== "pending" && !reopened)) return null;

  async function pick(choice: "accepted" | "declined") {
    setBusy(true);
    setFailed(false);
    const ok = await choose(choice);
    setBusy(false);
    if (ok) setReopened(false);
    else setFailed(true);
  }

  return (
    <div
      role="dialog"
      aria-label="Cookie choices"
      data-testid="cookie-banner"
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 p-4 shadow-lg backdrop-blur"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          We use essential storage to keep you signed in and to remember your cart. With your OK we
          also count which perfumes are viewed (an anonymous visitor cookie, no IP address) to adjust
          prices to demand and to offer a discount if you keep coming back to a perfume. Details in
          our{" "}
          <Link href="/privacy" className="underline underline-offset-4">
            privacy notice
          </Link>
          .
          {state === "accepted" && " Declining deletes the views stored for you."}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {failed && (
            <span role="alert" className="text-xs text-destructive">
              Could not save. Try again.
            </span>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={() => pick("declined")}>
            Decline
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => pick("accepted")}>
            Accept
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Footer button that opens the banner again. */
export function CookieSettingsButton() {
  return (
    <button
      type="button"
      className="underline underline-offset-4 hover:text-foreground"
      onClick={() => window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))}
    >
      Cookie settings
    </button>
  );
}
