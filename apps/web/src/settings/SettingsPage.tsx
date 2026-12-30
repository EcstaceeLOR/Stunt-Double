import { useState } from "react";
import { Foot } from "../design/Foot.tsx";
import type { ShowTime } from "../design/palette.ts";
import { forgetSettings, setSetting, useSetting, type Settings } from "../design/settings.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { HomeCountry } from "../help/HomeCountry.tsx";
import "../visits/visits.css";
import "./settings.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

export function SettingsPage({ show, onShow }: PageProps) {
  useTitle("Settings");
  const [said, setSaid] = useState("");
  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past plainly">
        <h1>Settings</h1>
        <p>They change right away, and only in this browser.</p>
        <Pick
          name="view"
          title="How much there is"
          text="Big and simple has large letters, and a first page with nothing on it but the question."
          options={[
            [undefined, "Everything"],
            ["simple", "Big and simple"],
          ]}
        />
        <Pick
          name="show-time"
          title="Time of day"
          options={[
            [undefined, "Same as my device"],
            ["day", "Day show"],
            ["night", "Night show"],
          ]}
        />
        <Pick
          name="motion"
          title="Movement"
          text="The rider, the crowd and the phone stand still, and nothing slides or flies in."
          options={[
            [undefined, "Same as my device"],
            ["less", "Keep it still"],
          ]}
        />
        <Pick
          name="film-sound"
          title="Films"
          text="Without sound, every film still has its words on the screen."
          options={[
            [undefined, "Read out loud"],
            ["off", "Silent"],
          ]}
        />
        <section>
          <h2>Where you live</h2>
          <p>So that the right phone numbers come first when something went wrong.</p>
          <p>
            <HomeCountry label="Country" />
          </p>
        </section>
        <section>
          <button
            type="button"
            className="plain"
            onClick={() => {
              forgetSettings();
              setSaid("Everything is back to how it was.");
            }}
          >
            Put everything back
          </button>
          <p role="status">{said}</p>
        </section>
      </main>
      <Foot />
    </>
  );
}

interface PickProps<Name extends keyof Settings> {
  name: Name;
  title: string;
  text?: string;
  options: [Settings[Name] | undefined, string][];
}

function Pick<Name extends keyof Settings>({ name, title, text, options }: PickProps<Name>) {
  const picked = useSetting(name);
  return (
    <fieldset className="pick" {...(text ? { "aria-describedby": `${name}-text` } : {})}>
      <legend>{title}</legend>
      {text && <p id={`${name}-text`}>{text}</p>}
      <div>
        {options.map(([value, label]) => (
          <label key={label}>
            <input
              type="radio"
              name={name}
              checked={picked === value}
              onChange={() => setSetting(name, value)}
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
