// The phone side: Android full-screen alerts, and web notifications on iPhone.
import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { VAPID_PUBLIC } from "./config";
import type { Backend } from "./types";

export type Setup = { notifications: boolean; fullScreen: boolean; overlay: boolean; battery: boolean };
type Launch = { qid?: string; pick?: number };
interface TeamAlert {
  status(): Promise<Setup>;
  open(o: { which: keyof Setup | "app" }): Promise<void>;
  token(): Promise<{ token: string }>;
  takeLaunch(): Promise<Launch>;
  clear(o: { qid: string }): Promise<void>;
  test(): Promise<void>;
  addListener(e: "alert", f: () => void): Promise<PluginListenerHandle>;
}
const native = registerPlugin<TeamAlert>("TeamAlert");
export const isDemo = import.meta.env.MODE === "demo";
export const isAndroidApp = Capacitor.getPlatform() === "android";
const ua = navigator.userAgent;
export const isIphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const isInstalled = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
export const isAndroidBrowser = !isAndroidApp && /Android/.test(ua);

const webPush = !isDemo && !isAndroidApp && "serviceWorker" in navigator && "PushManager" in window;

export async function setupStatus(): Promise<Partial<Setup>> {
  if (isDemo) return {};
  if (isAndroidApp) return native.status();
  return webPush ? { notifications: Notification.permission === "granted" } : {};
}
export async function openSetup(which: keyof Setup | "app") {
  if (isAndroidApp) return native.open({ which });
  const answer = await Notification.requestPermission();
  if (answer === "denied") throw new Error("Notifications are blocked. Turn them on for this app in your phone's settings.");
}

let saved = "";
// Safe to call often: it only talks to the server when the phone or the player changed.
export async function registerPhone(b: Backend, member: string) {
  if (isAndroidApp) {
    const { token } = await native.token();
    if (member + token !== saved) await b.registerDevice("android", token, null);
    saved = member + token;
  } else if (webPush && Notification.permission === "granted" && VAPID_PUBLIC) {
    const reg = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(VAPID_PUBLIC.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const sub = (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
    if (member + sub.endpoint !== saved) await b.registerDevice("web", sub.endpoint, sub.toJSON());
    saved = member + sub.endpoint;
  }
}

// An answer tapped on the notification itself.
export async function takeLaunch(): Promise<Launch> {
  if (isAndroidApp) return native.takeLaunch();
  const p = new URLSearchParams(location.search);
  if (!p.has("qid")) return {};
  history.replaceState(null, "", location.pathname);
  return { qid: p.get("qid")!, pick: p.has("pick") ? Number(p.get("pick")) : undefined };
}
export const testAlert = () => native.test();
export async function clearAlert(qid: string) {
  if (isAndroidApp) return native.clear({ qid });
  if (webPush) for (const n of await (await navigator.serviceWorker.ready).getNotifications({ tag: qid })) n.close();
}
export function onAlert(f: () => void) {
  if (isAndroidApp) void native.addListener("alert", f);
  else if (webPush) {
    void navigator.serviceWorker.register("./sw.js");
    navigator.serviceWorker.addEventListener("message", f);
  }
}

// The horn, for questions that arrive while the web version is open. The Android app plays it by itself.
// Browsers only allow sound after the first tap, so the audio is prepared then.
let audio: AudioContext | undefined, horn: AudioBuffer | undefined, playing: AudioBufferSourceNode | undefined;
if (!isAndroidApp && !isDemo) addEventListener("pointerdown", () => {
  if (audio) return void audio.resume();
  audio = new AudioContext();
  void audio.resume();
  fetch("./horn.mp3").then((r) => r.arrayBuffer()).then((b) => audio!.decodeAudioData(b)).then((b) => { horn = b; }).catch((e) => console.warn("horn", e));
});
export function ring() {
  if (isAndroidApp) return;
  stopRing();
  navigator.vibrate?.([700, 300, 700, 500, 700, 300, 700]); // iPhone has no web vibration
  if (!audio || !horn) { if (audio) setTimeout(() => { if (horn && !playing) ring(); }, 700); return; } // first tap: still loading
  void audio.resume();
  playing = audio.createBufferSource();
  playing.buffer = horn; playing.connect(audio.destination); playing.start();
}
export function stopRing() {
  navigator.vibrate?.(0);
  playing?.stop(); playing = undefined;
}
