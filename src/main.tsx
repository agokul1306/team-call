import { createRoot } from "react-dom/client";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow-semi-condensed/latin-700.css";
import "./style.css";
import { App } from "./App";
import { realBackend } from "./backend";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";
import { DemoShell } from "./DemoShell";
import { getLook, setLook } from "./look";
import { isDemo } from "./phone";

if (getLook() !== "auto") setLook(getLook());

const root = createRoot(document.getElementById("root")!);
if (isDemo) root.render(<DemoShell />);
else if (!SUPABASE_URL || !SUPABASE_KEY) root.render(<main className="app"><div className="page"><h1>Almost there</h1><p>Fill in src/config.ts, then build again. SETUP.md has the steps.</p></div></main>);
else root.render(<App backend={realBackend()} />);
