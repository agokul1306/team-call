// Tells old copies of the app that a newer one is out. The build number comes from GitHub.
import { useEffect, useState } from "react";
import { APK_URL } from "./config";
import { isAndroidApp, isDemo } from "./phone";
declare const __BUILD__: number;
const SITE = APK_URL.replace(/^https:\/\/github\.com\/([^/]+)\/([^/]+).*/, "https://$1.github.io/$2/");

export function useUpdate() {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    if (isDemo || !__BUILD__) return;
    const look = () => { if (!document.hidden) fetch(`${isAndroidApp ? SITE : "./"}version.json`, { cache: "no-store" }).then((r) => r.json()).then((v: { build: number }) => setNewer(v.build > __BUILD__)).catch(() => { /* offline */ }); };
    look(); document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  return newer ? { apk: isAndroidApp ? APK_URL : "" } : null;
}
