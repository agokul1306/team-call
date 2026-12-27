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
        <p>Arun can't use the app until he answers. Vijay looks after the app and the team: he approves new teams, gives out roles, creates matches and scores them.</p>
        <div className="seg" role="group" aria-label="Whose phone">
          <button aria-pressed={who === "m1"} onClick={() => pick("m1")}>Arun's phone</button>
          <button aria-pressed={who === "m0"} onClick={() => pick("m0")}>Vijay's phone (admin)</button>
        </div>
        <small>Sample team. Nothing is sent to anyone.</small>
      </header>
      <div className="handset"><App key={who} backend={backend} /></div>
    </div>
  );
}
