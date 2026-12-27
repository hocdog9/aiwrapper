import { GuestInitializationError } from "./guest-session";

type Turnstile = {
  render: (container: HTMLElement, options: {
    sitekey: string;
    appearance: "interaction-only";
    size: "flexible";
    retry: "never";
    callback: (token: string) => void;
    "error-callback": () => void;
    "expired-callback": () => void;
    "timeout-callback": () => void;
  }) => string;
  remove: (id: string) => void;
};

let loading: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
  if (loading) return loading;
  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const failed = () => {
      window.clearTimeout(timeout);
      script.remove();
      reject(new GuestInitializationError("verification_failed"));
    };
    const timeout = window.setTimeout(failed, 15000);
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onerror = failed;
    script.onload = () => {
      const api = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (!api) return failed();
      window.clearTimeout(timeout);
      resolve(api);
    };
    document.head.append(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export async function requestCaptchaToken(containerId: string): Promise<string | undefined> {
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  if (!sitekey) return undefined;
  const api = await loadTurnstile();
  const container = document.getElementById(containerId);
  if (!container) throw new GuestInitializationError("verification_failed");
  let widget: string | undefined;
  let timeout: number | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const failed = () => reject(new GuestInitializationError("verification_failed"));
      timeout = window.setTimeout(failed, 120000);
      widget = api.render(container, {
        sitekey, appearance: "interaction-only", size: "flexible", retry: "never",
        callback: token => token ? resolve(token) : failed(),
        "error-callback": failed,
        "expired-callback": failed,
        "timeout-callback": failed,
      });
    });
  } finally {
    window.clearTimeout(timeout);
    if (widget !== undefined) api.remove(widget);
  }
}
