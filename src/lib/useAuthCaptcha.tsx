import { useCallback, useMemo, useRef, useState, type ReactElement } from "react";
import TurnstileField, { type TurnstileFieldHandle } from "@/components/auth/TurnstileField";
import { authCaptchaSiteKey } from "./authCaptcha";

export interface AuthCaptcha {
  /** The current token, or null. */
  token: string | null;
  /** True while CAPTCHA is on and there is no token yet. */
  missing: boolean;
  /** Tokens work once: call after every Auth request that used one. */
  reset: () => void;
  /** The widget. Renders nothing when CAPTCHA is off. */
  field: ReactElement | null;
}

/** One Turnstile widget and its token for a form. Off unless the flag is set. */
export function useAuthCaptcha(action?: string): AuthCaptcha {
  const siteKey = useMemo(() => authCaptchaSiteKey(), []);
  const [token, setToken] = useState<string | null>(null);
  const handle = useRef<TurnstileFieldHandle>(null);
  const reset = useCallback(() => handle.current?.reset(), []);
  return {
    token,
    missing: Boolean(siteKey) && !token,
    reset,
    field: siteKey ? (
      <TurnstileField ref={handle} siteKey={siteKey} onToken={setToken} action={action} />
    ) : null,
  };
}
