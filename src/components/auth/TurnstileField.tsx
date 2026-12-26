import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () =>
        window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile did not load"));
      script.onerror = () => reject(new Error("Turnstile did not load"));
      document.head.appendChild(script);
    }).catch((error) => {
      scriptPromise = null;
      throw error;
    }) as Promise<TurnstileApi>;
  }
  return scriptPromise;
}

export interface TurnstileFieldHandle {
  /** Tokens work once. Call after every Auth request that used one. */
  reset: () => void;
}

interface TurnstileFieldProps {
  siteKey: string | null;
  onToken: (token: string | null) => void;
  action?: string;
}

/** Renders nothing when siteKey is null, so the form behaves as before. */
const TurnstileField = forwardRef<TurnstileFieldHandle, TurnstileFieldProps>(
  function TurnstileField({ siteKey, onToken, action }, ref) {
    const widgetHost = useRef<HTMLDivElement>(null);
    const widgetId = useRef<string | null>(null);
    const tokenCallback = useRef(onToken);
    const [failed, setFailed] = useState(false);
    tokenCallback.current = onToken;

    useImperativeHandle(
      ref,
      () => ({
        reset: () => {
          tokenCallback.current(null);
          if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
        },
      }),
      [],
    );

    useEffect(() => {
      if (!siteKey) return;
      let cancelled = false;
      loadTurnstile()
        .then((turnstile) => {
          if (cancelled || !widgetHost.current) return;
          widgetId.current = turnstile.render(widgetHost.current, {
            sitekey: siteKey,
            action,
            language: "sv",
            callback: (token: string) => tokenCallback.current(token),
            "expired-callback": () => tokenCallback.current(null),
            "error-callback": () => tokenCallback.current(null),
          });
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
      return () => {
        cancelled = true;
        tokenCallback.current(null);
        if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      };
    }, [siteKey, action]);

    if (!siteKey) return null;
    return (
      <div className="space-y-2">
        <div ref={widgetHost} />
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            Säkerhetskontrollen kunde inte laddas. Kontrollera anslutningen och ladda om sidan.
          </p>
        )}
      </div>
    );
  },
);

export default TurnstileField;
