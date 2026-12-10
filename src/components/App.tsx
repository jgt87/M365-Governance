import { formatCount } from "../lib/format";

export function App() {
  return (
    <main className="app">
      <h1>{"M365 Governance"}</h1>
      <p className="muted">{formatCount(0, "item")}</p>
      <button type="button" className="btn">Start</button>
    </main>
  );
}
