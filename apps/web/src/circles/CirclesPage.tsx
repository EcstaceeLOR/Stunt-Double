import type { Circle, CirclePoster } from "@stunt-double/shared/circle";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import { useEffect, useState, type SubmitEvent } from "react";
import { type Me, whoAmI } from "../api.ts";
import { moodOf } from "../case/headline.ts";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import { inMood, type ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { canTell, subscribeHere } from "../phone/worker.ts";
import { signInAt } from "../visits/AccountBox.tsx";
import { Delete } from "../visits/Delete.tsx";
import { locale } from "../words/language.ts";
import * as circles from "./circles-api.ts";
import { Helmet } from "./Helmet.tsx";
import "../visits/visits.css";
import "./circles.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** People who look out for each other, and what they showed one another. */
export function CirclesPage({ show, onShow }: PageProps) {
  useTitle("Your circles");
  const [me, setMe] = useState<Me | null>();
  const [mine, setMine] = useState<Circle[]>();
  const [problem, setProblem] = useState("");
  const load = async (): Promise<void> => {
    const who = await whoAmI();
    setMe(who);
    if (!who?.email) return;
    const found = await circles.myCircles();
    if ("ok" in found) setMine(found.ok);
    else setProblem(found.no);
  };
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);
  const after = (done: circles.Answered<unknown>): void => {
    setProblem("no" in done ? done.no : "");
    if ("ok" in done) void load();
  };

  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past circles">
        <h1>Your circles</h1>
        <p>
          A circle is a few people who look out for each other. They see what you choose to show
          them, and nothing else.
        </p>
        <p role="status" className="problem">
          {problem}
        </p>
        {me === null && <p>We can’t get them right now. Open this page again in a minute.</p>}
        {me?.signIn === false && <p>There are no accounts on this site yet, so no circles.</p>}
        {me?.signIn && me.email === null && (
          <a className="go" href={signInAt("/circles")}>
            Sign in to start one
          </a>
        )}
        {mine?.map((circle) => (
          <OneCircle key={circle.id} circle={circle} show={show} after={after} />
        ))}
        {mine && <Start first={mine.length === 0} after={after} />}
        {mine && mine.length > 0 && canTell() && <Bell />}
      </main>
      <Foot />
    </>
  );
}

function OneCircle({
  circle,
  show,
  after,
}: {
  circle: Circle;
  show: ShowTime;
  after: (done: circles.Answered<unknown>) => void;
}) {
  const { id, name, members, keeper, alerts, visits } = circle;
  const me = members.find(({ you }) => you);
  return (
    <section className="circle" aria-label={name}>
      <h2 translate="no">{name}</h2>
      <ul className="crew">
        {members.map((member, n) => (
          <li key={member.id}>
            <Helmet name={member.name} nth={n} you={member.you} />
            {keeper && !member.you && (
              <Delete
                label={`Take ${member.name} out`}
                sure={`Take ${member.name} out? What they showed the circle goes too.`}
                button="Take out"
                onDelete={async () => {
                  const done = await circles.removeMember(id, member.id);
                  after(done);
                  return "ok" in done;
                }}
              />
            )}
          </li>
        ))}
      </ul>
      {keeper && <Invite circle={circle} />}
      <label className="tick">
        <input
          type="checkbox"
          checked={alerts}
          onChange={(event) => void circles.setAlerts(id, event.target.checked).then(after)}
        />
        <span>
          When my Double finds a scam, show it to this circle.{" "}
          {alerts
            ? "They see the film, never your message."
            : "This is off, and only you can switch it on."}
        </span>
      </label>
      {visits.length === 0 ? (
        <p>Nobody has shown anything yet. After a visit, pick “Ask your circle”.</p>
      ) : (
        <ul className="posters">
          {visits.map((visit) => (
            <Poster key={visit.id} visit={visit} show={show} />
          ))}
        </ul>
      )}
      {me && (
        <Delete
          label="Leave this circle"
          sure={
            members.length === 1
              ? "Leave? You’re the last one, so the circle ends."
              : "Leave? What you showed the circle goes with you."
          }
          button="Leave"
          onDelete={async () => {
            const done = await circles.removeMember(id, me.id);
            after(done);
            return "ok" in done;
          }}
        />
      )}
    </section>
  );
}

const DAY = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });

function Invite({ circle: { id, invitedUntil } }: { circle: Circle }) {
  const [link, setLink] = useState("");
  const [until, setUntil] = useState(invitedUntil);
  const [said, setSaid] = useState("");
  const make = async (): Promise<void> => {
    const made = await circles.invite(id);
    if ("no" in made) {
      setSaid(made.no);
      return;
    }
    const address = `${location.origin}/join/${made.ok.code}`;
    setLink(address);
    setUntil(made.ok.until);
    try {
      await navigator.clipboard.writeText(address);
      setSaid("Copied. Send it only to people you trust.");
    } catch {
      setSaid("Send it only to people you trust.");
    }
  };
  const stop = async (): Promise<void> => {
    if ("no" in (await circles.stopInviting(id))) return;
    setLink("");
    setUntil(null);
    setSaid("The invitation doesn’t work any more.");
  };
  return (
    <div className="invite">
      {link && (
        <input
          readOnly
          value={link}
          aria-label="Invitation link"
          onFocus={(event) => event.target.select()}
        />
      )}
      <button type="button" className="plain" onClick={() => void make()}>
        {until ? "Make a new invitation" : "Invite somebody"}
      </button>
      {until && (
        <button type="button" className="plain" onClick={() => void stop()}>
          Switch the invitation off
        </button>
      )}
      <p role="status">
        {said}
        {until ? ` It works until ${DAY.format(until)}.` : ""}
      </p>
    </div>
  );
}

function Poster({ visit, show }: { visit: CirclePoster; show: ShowTime }) {
  const { id, from, asks, answers, address, outcome, headline, picture, at } = visit;
  const { sky, onSky } = inMood(moodOf({ verdict: outcome && { outcome } }), show);
  return (
    <li>
      <Go
        to={`/circle/${id}`}
        className="poster"
        style={{ background: `linear-gradient(${sky.join()})`, color: onSky }}
      >
        <h3>{outcome ? OUTCOME_NAMES[outcome] : "No verdict"}</h3>
        <p className="where">
          {from ?? "You"}
          {asks ? (from ? " would like your opinion" : ", asking the circle") : ""}
        </p>
        {headline ? <p>{headline}</p> : <p translate="no">{address}</p>}
        {answers > 0 && (
          <p className="where">{answers === 1 ? "1 answer" : `${answers} answers`}</p>
        )}
        <time dateTime={new Date(at).toISOString()}>{DAY.format(at)}</time>
        {picture && (
          <img src={`/api/circles/visits/${id}/media/${picture}`} alt="" loading="lazy" />
        )}
      </Go>
    </li>
  );
}

function Start({
  first,
  after,
}: {
  first: boolean;
  after: (done: circles.Answered<unknown>) => void;
}) {
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const form = event.currentTarget;
    const said = new FormData(form);
    const text = (name: string): string => {
      const value = said.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    void circles.makeCircle(text("name"), text("as")).then((done) => {
      if ("ok" in done) form.reset();
      after(done);
    });
  };
  return (
    <form className="start" onSubmit={submit}>
      <h2>{first ? "Start your first circle" : "Start another circle"}</h2>
      <label>
        What it’s called
        <input name="name" required maxLength={60} placeholder="Family" autoComplete="off" />
      </label>
      <label>
        What they call you
        <input name="as" required maxLength={40} autoComplete="given-name" />
      </label>
      <button className="go">Start the circle</button>
    </form>
  );
}

/** Nobody has to keep this page open to hear that somebody needs them. */
function Bell() {
  const [state, setState] = useState<"idle" | "on" | "off">("idle");
  const ask = async (): Promise<void> => {
    const endpoint = await subscribeHere();
    setState(endpoint && "ok" in (await circles.ring(endpoint)) ? "on" : "off");
  };
  return (
    <div className="account">
      <p role="status">
        {state === "on"
          ? "This device tells you when somebody in a circle shows you something."
          : state === "off"
            ? "Your browser said no, so look in here now and then."
            : "Get a notification when somebody asks for your opinion."}
      </p>
      {state === "idle" && (
        <button type="button" className="plain" onClick={() => void ask()}>
          Tell me on this device
        </button>
      )}
    </div>
  );
}
