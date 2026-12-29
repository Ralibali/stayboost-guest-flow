/**
 * Cloudflare Turnstile for Supabase Auth. Off unless both variables are set:
 *
 *   VITE_AUTH_CAPTCHA_ENABLED=true
 *   VITE_TURNSTILE_SITE_KEY=<site key from the Cloudflare dashboard>
 *
 * Turn this on in the app before CAPTCHA protection is turned on in Supabase
 * Auth. With protection on, Supabase rejects password sign-in and signup
 * that carry no token.
 */
type CaptchaEnv = { VITE_AUTH_CAPTCHA_ENABLED?: string; VITE_TURNSTILE_SITE_KEY?: string };

export function authCaptchaSiteKey(env: CaptchaEnv = import.meta.env as CaptchaEnv): string | null {
  if (env.VITE_AUTH_CAPTCHA_ENABLED?.trim().toLowerCase() !== "true") return null;
  const key = env.VITE_TURNSTILE_SITE_KEY?.trim();
  return key || null;
}

/** Spread into the options of a Supabase Auth call. Adds nothing without a token. */
export function captchaOptions(token: string | null | undefined): { captchaToken?: string } {
  return token ? { captchaToken: token } : {};
}
