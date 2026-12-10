"use client";

import { useState } from "react";
import { BASE_PATH } from "@/lib/basePath";
import styles from "./login.module.css";

const AUTH_API = `${BASE_PATH}/api/auth`;

/**
 * "Continue with Google", without a server action.
 *
 * The button used to be a server action that called signIn(), so the
 * Google address came back as a 303 to a background fetch. Since December
 * that reply never reached browsers on the university network (the POST
 * failed with ERR_EMPTY_RESPONSE), even though the server sent it.
 *
 * This asks Auth.js for the address as JSON instead (X-Auth-Return-Redirect),
 * then navigates to it. A plain form POST would not work either: IIS ARR
 * rewrites the host of every Location header to our own, so a 302 to Google
 * arrives as http://mis-healthsci.mfu.ac.th/o/oauth2/… . The JSON body is
 * left alone.
 */
export function GoogleSignInButton({
  callbackUrl,
  label,
  describedBy,
}: {
  /** Where to land after sign-in, without BASE_PATH (e.g. "/dashboard"). */
  callbackUrl: string;
  label: string;
  describedBy?: string;
}) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  const start = async () => {
    setPending(true);
    setFailed(false);
    try {
      // Sets the CSRF cookie and returns the matching token.
      const csrf = await fetch(`${AUTH_API}/csrf`, { cache: "no-store" });
      const { csrfToken } = (await csrf.json()) as { csrfToken?: string };
      if (!csrfToken) throw new Error("No CSRF token");

      const res = await fetch(`${AUTH_API}/signin/google`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-Auth-Return-Redirect": "1",
        },
        body: new URLSearchParams({ csrfToken, callbackUrl }),
      });
      const { url } = (await res.json()) as { url?: string };
      if (!url) throw new Error("No sign-in URL");
      window.location.href = url;
    } catch {
      setPending(false);
      setFailed(true);
    }
  };

  return (
    <div className={styles.signInForm}>
      <button
        type="button"
        className={styles.googleButton}
        aria-describedby={describedBy}
        disabled={pending}
        onClick={start}
      >
        <span aria-hidden="true" className={styles.googleGlyph}>G</span>
        {label}
      </button>
      {failed && (
        <p role="alert" className={styles.accessNote}>
          Couldn&apos;t reach Google sign-in. Please try again.
        </p>
      )}
    </div>
  );
}
