import type { CaseView, FollowUp } from "@stunt-double/shared";
import { WATCH_DAYS } from "@stunt-double/shared/outside";
import { practiceSite } from "@stunt-double/shared/practice";
import { useEffect, useState } from "react";
import { keepWatching, mailAddress, send, type Sent, stopWatching } from "../api.ts";
import { goTo } from "../route.ts";
import { Delete } from "../visits/Delete.tsx";
import { locale } from "../words/language.ts";

const DAY = new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" });
const TIME = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

const wantsEmail = ({ verdict, runs, url }: CaseView): boolean =>
  (verdict?.outcome === "scam" || verdict?.outcome === "very_suspicious") &&
  practiceSite(url) === null &&
  runs.some(({ steps }) => steps.some(({ requested }) => requested.includes("email")));

/** What the scammer does with the address it was given, or the offer to find out. */
export function Afterwards({ view }: { view: CaseView }) {
  if (view.watching) return <Watched id={view.id} watching={view.watching} />;
  return wantsEmail(view) ? <Offer id={view.id} /> : null;
}

/** Goes to the new visit, or says why there is none. */
function useSending(): [problem: string, busy: boolean, go: (sent: Promise<Sent>) => void] {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const go = (sending: Promise<Sent>): void => {
    setBusy(true);
    setProblem("");
    void sending.then((sent) => {
      if (sent.to === "case") goTo(`/case/${sent.id}`);
      else if (sent.to === "problem") setProblem(sent.message);
      setBusy(false);
    });
  };
  return [problem, busy, go];
}

function Offer({ id }: { id: string }) {
  const [possible, setPossible] = useState(false);
  const [problem, busy, go] = useSending();
  useEffect(() => {
    let here = true;
    void mailAddress().then((found) => {
      if (here) setPossible(found !== null);
    });
    return () => {
      here = false;
    };
  }, []);
  if (!possible) return null;
  return (
    <section className="reasons">
      <h2>What will they do with the address?</h2>
      <p className="film-note">
        This page wanted an email address. We can send another Double that leaves one with a real
        mailbox behind it. For {WATCH_DAYS} days you’ll see here what they write to it. Nobody ever
        answers them.
      </p>
      <div className="after">
        <button
          type="button"
          className="plain"
          disabled={busy}
          onClick={() => go(keepWatching(id))}
        >
          {busy ? "Making a mailbox" : "Keep watching them"}
        </button>
      </div>
      <p className="film-note" role="status">
        {problem}
      </p>
    </section>
  );
}

function Watched({
  id,
  watching: { given, until, over, emails },
}: {
  id: string;
  watching: NonNullable<CaseView["watching"]>;
}) {
  const [stopped, setStopped] = useState(over);
  const [problem, busy, go] = useSending();
  const wait = stopped
    ? "We’ve stopped watching, and the mailbox is gone."
    : `Anything they write shows up here until ${DAY.format(until)}.`;
  return (
    <section className="reasons">
      <h2>{emails.length > 0 ? "Then they wrote." : "What came afterwards."}</h2>
      <p className="film-note">
        {given
          ? `The page has the address of a mailbox that works. ${emails.length > 0 || stopped ? "" : "Nothing has come yet. "}${wait}`
          : "This time the page didn’t take the address, so nobody can write to it."}
      </p>
      {emails.length > 0 && (
        <div className="letters">
          {emails.map((email) => (
            <Email key={`${email.at} ${email.subject}`} email={email} busy={busy} go={go} />
          ))}
        </div>
      )}
      <p className="film-note" role="status">
        {problem}
      </p>
      {given && !stopped && (
        <div className="after">
          <Delete
            label="Stop watching"
            sure="Stop watching? The mailbox is deleted. What has come so far stays here."
            button="Stop"
            onDelete={async () => {
              const done = await stopWatching(id);
              if (done) setStopped(true);
              return done;
            }}
          />
        </div>
      )}
    </section>
  );
}

function Email({
  email: { at, from, subject, text, links, files },
  busy,
  go,
}: {
  email: FollowUp;
  busy: boolean;
  go: (sent: Promise<Sent>) => void;
}) {
  return (
    <article>
      {subject ? <h3 translate="no">{subject}</h3> : <h3>No subject</h3>}
      <p>
        From {from}, <time dateTime={new Date(at).toISOString()}>{TIME.format(at)}</time>
      </p>
      {text && <blockquote translate="no">{text}</blockquote>}
      {files.length > 0 && <p>With it came {files.join(", ")}. Nobody opened that.</p>}
      {links.length > 0 && (
        <ul>
          {links.map((link) => (
            <li key={link}>
              <span translate="no">{link}</span>
              <button
                type="button"
                className="plain"
                disabled={busy}
                aria-label={`Send a Double to ${link}`}
                onClick={() => go(send(link))}
              >
                Send a Double
              </button>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
