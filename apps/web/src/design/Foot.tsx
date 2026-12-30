import { Go } from "./Go.tsx";

export function Foot() {
  return (
    <footer className="foot">
      <p>
        If the Double finds nothing bad, it says exactly that. It never promises that a link is
        safe.
      </p>
      <nav aria-label="More">
        <Go to="/visits">Your visits</Go>
        <Go to="/phone">On your phone</Go>
        <Go to="/settings">Settings</Go>
        <Go to="/privacy">Privacy</Go>
      </nav>
    </footer>
  );
}
