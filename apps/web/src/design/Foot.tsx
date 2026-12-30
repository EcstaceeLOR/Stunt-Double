import { isEnglish, language, LANGUAGES, speak } from "../words/language.ts";
import { Go } from "./Go.tsx";

/** English is always there. The others are, once somebody who speaks them has read them. */
const OFFERED = [
  { code: "en", name: "English", checked: true },
  ...LANGUAGES.filter(({ checked }) => checked),
];
const CHECKED = OFFERED.some(({ code }) => code === language);

export function Foot() {
  return (
    <footer className="foot">
      <p>
        If the Double finds nothing bad, it says exactly that. It never promises that a link is
        safe.
      </p>
      {!CHECKED && <p>No fluent speaker has read this translation yet, so it may have mistakes.</p>}
      {(OFFERED.length > 1 || !isEnglish) && (
        <div role="group" aria-label="Language">
          {OFFERED.map(({ code, name }) => (
            <button
              key={code}
              type="button"
              className="plain"
              lang={code}
              translate="no"
              aria-pressed={code === language}
              onClick={() => speak(code)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <nav aria-label="More">
        <Go to="/visits">Your visits</Go>
        <Go to="/phone">On your phone</Go>
        <Go to="/settings">Settings</Go>
        <Go to="/privacy">Privacy</Go>
      </nav>
    </footer>
  );
}
