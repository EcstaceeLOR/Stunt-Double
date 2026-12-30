import type { MyVisits, PastVisit } from "@stunt-double/shared";
import { useEffect, useState } from "react";
import { deleteVisits, type Me, myVisits, whoAmI } from "../api.ts";
import { moodOf } from "../case/headline.ts";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import { inMood, type ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { goTo } from "../route.ts";
import { locale } from "../words/language.ts";
import { AccountBox } from "./AccountBox.tsx";
import { Delete } from "./Delete.tsx";
import { findVisits, titleOf } from "./find.ts";
import "./visits.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** With fewer than this, everything is in sight anyway. */
const WORTH_SEARCHING = 4;

/** Everything this person has sent a Double to, like posters of past shows. */
export function Visits({ show, onShow }: PageProps) {
  useTitle("Your visits");
  const [mine, setMine] = useState<MyVisits | "offline">();
  const [me, setMe] = useState<Me | null>(null);
  const [words, setWords] = useState("");
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    let here = true;
    void Promise.all([myVisits(), whoAmI()]).then(([found, who]) => {
      if (!here) return;
      setMine(found ?? "offline");
      setMe(who);
    });
    return () => {
      here = false;
    };
  }, []);

  const visits = mine && mine !== "offline" ? mine.visits : [];
  const titles = [...new Set(visits.map(titleOf))];
  const found = findVisits(visits, words, title);

  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past">
        <h1>Your visits</h1>
        {mine === "offline" ? (
          <p>We can’t get them right now. Check your connection and open this page again.</p>
        ) : !mine ? (
          <p>Finding them.</p>
        ) : mine.visits.length === 0 ? (
          <>
            <p>
              You haven’t sent a Double anywhere yet. When you do, the film waits for you here for{" "}
              {mine.keepDays} days.
            </p>
            <button type="button" className="go" onClick={() => goTo("/")}>
              Check a message
            </button>
          </>
        ) : (
          <>
            <p>
              {me?.email ? "Only you" : "Only this browser"} can list them. Each one is deleted{" "}
              {mine.keepDays} days after the visit.
            </p>
            {visits.length >= WORTH_SEARCHING && (
              <search className="find">
                <label>
                  Find a visit
                  <input
                    type="search"
                    value={words}
                    placeholder="A site, or a word"
                    onChange={(event) => setWords(event.currentTarget.value)}
                  />
                </label>
                {titles.length > 1 && (
                  <div role="group" aria-label="Show only">
                    {[null, ...titles].map((one) => (
                      <button
                        key={one}
                        type="button"
                        className="plain"
                        aria-pressed={title === one}
                        onClick={() => setTitle(one)}
                      >
                        {one ?? "All of them"}
                      </button>
                    ))}
                  </div>
                )}
                <p role="status">
                  {found.length === visits.length
                    ? `${visits.length} visits`
                    : `${found.length} of ${visits.length} visits`}
                </p>
              </search>
            )}
            <ul className="posters">
              {found.map((visit) => (
                <Poster key={visit.id} visit={visit} show={show} />
              ))}
            </ul>
            <div className="all">
              <a className="plain" href="/api/visits/download" download>
                Download them all
              </a>
              <Delete
                label="Delete them all"
                sure="Delete every visit, with its film? Nobody can bring them back."
                onDelete={async () => {
                  const gone = await deleteVisits();
                  setMine((await myVisits()) ?? "offline");
                  return gone;
                }}
              />
            </div>
          </>
        )}
        {me && <AccountBox me={me} />}
      </main>
      <Foot />
    </>
  );
}

const DAY = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" });

function Poster({ visit, show }: { visit: PastVisit; show: ShowTime }) {
  const { id, host, outcome, headline, picture, createdAt, emails } = visit;
  const { sky, onSky } = inMood(moodOf({ verdict: outcome && { outcome } }), show);
  return (
    <li>
      <Go
        to={`/case/${id}`}
        className="poster"
        style={{ background: `linear-gradient(${sky.join()})`, color: onSky }}
      >
        <h2>{titleOf(visit)}</h2>
        <p className="where" translate="no">
          {host}
        </p>
        {headline && <p>{headline}</p>}
        {emails > 0 && (
          <p>{emails === 1 ? "Then they wrote." : `Then they wrote ${emails} times.`}</p>
        )}
        <time dateTime={new Date(createdAt).toISOString()}>{DAY.format(createdAt)}</time>
        {picture && <img src={`/api/cases/${id}/media/${picture}`} alt="" loading="lazy" />}
      </Go>
    </li>
  );
}
