import type { CaseView, RequestedItem } from "@stunt-double/shared";
import { useState } from "react";
import { CHECKED, HELP, type Contact, type Country } from "./contacts.ts";
import { ADVICE, GIVEN, tipFor, wantedBy, type Given } from "./steps.ts";
import "./help.css";

type Outcome = NonNullable<CaseView["verdict"]>["outcome"];

interface NextStepsProps {
  outcome: Outcome;
  /** Everything the page asked for. */
  asked: RequestedItem[];
  /** Where the message seems to be aimed. Only a first guess. */
  country: Country | undefined;
}

const COUNTRIES = (Object.entries(HELP) as [Country, (typeof HELP)[Country]][]).sort(
  ([, a], [, b]) => a.country.localeCompare(b.country),
);

/** What to do now. Written for someone who may have gone through with it before asking us. */
export function NextSteps({ outcome, asked, country }: NextStepsProps) {
  const [given, setGiven] = useState<ReadonlySet<Given>>(new Set());
  const [home, setHome] = useState<Country | "other">(country ?? "other");
  const wanted = wantedBy(asked);

  if (outcome === "could_not_tell" || outcome === "nothing_bad_this_time")
    return (
      <section className="next" id="next">
        <h2>What to do now</h2>
        <p>
          {outcome === "could_not_tell"
            ? "Treat it as a trap until you know better. Ask the sender about it, using a number or an app you already had."
            : "This is only what happened this time. If you weren’t expecting the message, go to the site yourself instead of using the link."}
        </p>
      </section>
    );

  const toggle = (item: Given): void => {
    setGiven((before) => {
      const next = new Set(before);
      if (!next.delete(item)) next.add(item);
      return next;
    });
  };
  const help = home === "other" ? undefined : HELP[home];
  // What this page asked for comes first. Anything else might have gone in another message.
  const choices = [...wanted, ...GIVEN.filter((item) => !wanted.includes(item))];
  const todo = GIVEN.filter((item) => given.has(item));

  return (
    <section className="next" id="next">
      <h2>Did you already give them something?</h2>
      <p>It happens to careful people every day. Pick what they have, and start at the top.</p>
      <div className="given" role="group" aria-label="What they already have">
        {choices.map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={given.has(item)}
            onClick={() => toggle(item)}
          >
            {ADVICE[item].name}
          </button>
        ))}
      </div>

      <ol className="todo" aria-live="polite">
        {todo.map((item, n) => {
          const { title, text, bank } = ADVICE[item];
          const first = todo.findIndex((other) => ADVICE[other].bank) === n;
          return (
            <li key={item}>
              <h3>{title}</h3>
              <p>{text}</p>
              {bank && first && help?.bank && <Reach contact={help.bank} />}
            </li>
          );
        })}
        <li key="message">
          <h3>{todo.length > 0 ? "Stop talking to them." : "Nothing? Then you’re fine."}</h3>
          <p>
            Don’t reply and don’t open the link again. Keep a screenshot of the message for your
            report, then delete it.
          </p>
        </li>
        <li key="report">
          <h3>Report it.</h3>
          <label>
            Where do you live?{" "}
            <select
              value={home}
              onChange={(event) => setHome(event.currentTarget.value as Country | "other")}
            >
              {COUNTRIES.map(([code, { country: name }]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
              <option value="other">Somewhere else</option>
            </select>
          </label>
          {help ? (
            <>
              {help.report.map((contact) => (
                <Reach contact={contact} key={contact.href} />
              ))}
              <small>We compared these with the official sites on {CHECKED}.</small>
            </>
          ) : (
            <p>
              We haven’t checked the contacts for your country yet. Tell your local police, and your
              bank if money or card details are involved. Find their numbers yourself, not in the
              message.
            </p>
          )}
        </li>
      </ol>

      <h2>How to spot it next time</h2>
      <p>{tipFor(wanted)}</p>
    </section>
  );
}

function Reach({ contact }: { contact: Contact }) {
  const phone = contact.href.startsWith("tel:");
  return (
    <div className="reach">
      <p>
        <b>{contact.name}</b> {contact.what}.{" "}
        <a href={contact.source} target="_blank" rel="noopener noreferrer">
          Official page
        </a>
      </p>
      <a
        className="plain"
        href={contact.href}
        {...(phone ? {} : { target: "_blank", rel: "noopener noreferrer" })}
      >
        {contact.label}
      </a>
    </div>
  );
}
