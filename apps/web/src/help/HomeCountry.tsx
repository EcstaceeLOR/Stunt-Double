import { setSetting, useSetting } from "../design/settings.ts";
import { HELP, type Country } from "./contacts.ts";

const COUNTRIES = (Object.entries(HELP) as [Country, (typeof HELP)[Country]][]).sort(
  ([, a], [, b]) => a.country.localeCompare(b.country),
);

interface HomeCountryProps {
  label: string;
  /** Shown until somebody picks one. */
  guess?: Country | undefined;
}

/** Where somebody lives, for the right phone numbers. It never leaves their browser. */
export function HomeCountry({ label, guess }: HomeCountryProps) {
  const home = useSetting("home") ?? guess ?? "other";
  return (
    <label>
      {label}{" "}
      <select
        value={home}
        onChange={(event) => setSetting("home", event.currentTarget.value as Country | "other")}
      >
        {COUNTRIES.map(([code, { country }]) => (
          <option key={code} value={code}>
            {country}
          </option>
        ))}
        <option value="other">Somewhere else</option>
      </select>
    </label>
  );
}
