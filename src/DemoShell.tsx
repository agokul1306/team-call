import { useState } from "react";
import { App } from "./App";
import { demoAs, demoBackend } from "./demo";
const backend = demoBackend();
export function DemoShell() {
  const [who, setWho] = useState("m1");
  const pick = (id: string) => { location.hash = ""; setWho(id); demoAs(id); };
  return (
    <div className="demo">
      <header>
        <h1>Church Guys app demo</h1>
        <p>Arun can't use the app until he answers. As captain, you can create a match or series, pick the playing XI with guests, do the toss and score ball by ball.</p>
        <div className="seg" role="group" aria-label="Whose phone">
          <button aria-pressed={who === "m1"} onClick={() => pick("m1")}>Arun's phone</button>
          <button aria-pressed={who === "m0"} onClick={() => pick("m0")}>Captain's phone</button>
        </div>
        <small>Sample team. Nothing is sent to anyone.</small>
      </header>
      <div className="handset"><App key={who} backend={backend} /></div>
    </div>
  );
}
