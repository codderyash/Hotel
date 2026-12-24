/**
 * Automatic offline-safe application updater.
 * - Checks /version.json (uncached) every 30s and on tab focus / reconnect.
 * - Never wipes localStorage (login session, language, sound settings preserved).
 * - Triggers safe reload only when a genuinely new buildId is deployed.
 */

export interface AppVersionInfo {
  version: string;
  buildId: string;
  builtAt?: string;
}

const KNOWN_BUILD_KEY = "scanserve_known_build_id";

export async function fetchDeployedVersion(): Promise<AppVersionInfo | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as AppVersionInfo;
    if (!data?.buildId) return null;
    return data;
  } catch {
    return null;
  }
}

export function getKnownBuildId(): string | null {
  try {
    return localStorage.getItem(KNOWN_BUILD_KEY);
  } catch {
    return null;
  }
}

export function markBuildIdSeen(buildId: string): void {
  try {
    localStorage.setItem(KNOWN_BUILD_KEY, buildId);
  } catch {
    // ignore storage errors
  }
}

export async function applySafeUpdate(newBuildId?: string): Promise<void> {
  if (newBuildId) markBuildIdSeen(newBuildId);
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (r) => {
          try {
            await r.update();
            r.waiting?.postMessage("SKIP_WAITING");
          } catch {
            // ignore
          }
        })
      );
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cache clear errors
  }
  window.location.reload();
}

export function startAutoUpdateWatcher(
  onUpdateAvailable: (info: AppVersionInfo) => void
): () => void {
  let stopped = false;

  const check = async () => {
    if (stopped) return;
    const remote = await fetchDeployedVersion();
    if (!remote || stopped) return;
    const local = getKnownBuildId();
    if (!local) {
      markBuildIdSeen(remote.buildId);
      return;
    }
    if (local !== remote.buildId) {
      onUpdateAvailable(remote);
    }
  };

  void check();
  const timer = window.setInterval(() => void check(), 30000);
  const onVis = () => {
    if (document.visibilityState === "visible") void check();
  };
  const onOnline = () => void check();
  document.addEventListener("visibilitychange", onVis);
  window.addEventListener("online", onOnline);

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      reg.update().catch(() => {});
    }).catch(() => {});
  }

  return () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("online", onOnline);
  };
}
