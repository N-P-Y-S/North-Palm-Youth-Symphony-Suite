import type { Reachability, SuitePresence } from "./types";

const CHECK_TIMEOUT_MS = 8000;

function withTimeout(signal?: AbortSignal): { controller: AbortController; timer: number } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return { controller, timer };
}

async function request(url: string, method: "HEAD" | "GET", signal: AbortSignal): Promise<Response> {
  return fetch(url, { method, cache: "no-store", redirect: "follow", signal });
}

export async function checkLiveUrl(url: string, signal?: AbortSignal): Promise<Reachability> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "unreachable";
  }

  const { controller, timer } = withTimeout(signal);
  try {
    try {
      const head = await request(url, "HEAD", controller.signal);
      if (head.ok) return "live";
    } catch {
      /* HEAD may be blocked; fall through to GET */
    }

    const get = await request(url, "GET", controller.signal);
    if (get.ok) return "live";
    if (get.status >= 500 || get.status === 404) return "unreachable";
    return "unknown";
  } catch {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return "unreachable";
    return "unknown";
  } finally {
    window.clearTimeout(timer);
  }
}

export function isStandaloneDisplay(): boolean {
  const media = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = "standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return media || iosStandalone;
}

export function suitePresence(): SuitePresence {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";
  return isStandaloneDisplay() ? "installed" : "live";
}
