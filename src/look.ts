// Light, dark, lime or the phone's own setting. Kept on this phone only.
export type Look = "auto" | "light" | "dark" | "lime";
export const getLook = (): Look => { try { return (localStorage.getItem("tc-look") as Look) || "auto"; } catch { return "auto"; } };
export function setLook(l: Look) {
  try { localStorage.setItem("tc-look", l); } catch { /* private mode */ }
  if (l === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = l;
}
