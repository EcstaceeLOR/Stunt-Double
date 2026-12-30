import type { MyVisits, PastVisit } from "@stunt-double/shared";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import { useEffect, useState } from "react";
import { deleteVisits, myVisits } from "../api.ts";
import { moodOf } from "../case/headline.ts";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import { inMood, type ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { goTo } from "../route.ts";
import { Delete } from "./Delete.tsx";
import "./visits.css";

interface PageProps {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** Everything this browser has sent a Double to, like posters of past shows. */
export function Visits({ show, onShow }: PageProps) {
  useTitle("Your visits");
  const [mine, setMine] = useState<MyVisits | "offline">();
  useEffect(() => {
    let here = true;
    void myVisits().then((found) => {
      if (here) setMine(found ?? "offline");
    });
    return () => {
      here = false;
    };
  }, []);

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
              Only this browser can list them. Each one is deleted {mine.keepDays} days after the
              visit.
            </p>
            <ul className="posters">
              {mine.visits.map((visit) => (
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
      </main>
      <Foot />
    </>
  );
}

const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "long" });

function Poster({ visit, show }: { visit: PastVisit; show: ShowTime }) {
  const { id, status, host, outcome, headline, picture, createdAt } = visit;
  const { sky, onSky } = inMood(moodOf({ verdict: outcome && { outcome } }), show);
  const title = outcome
    ? OUTCOME_NAMES[outcome]
    : status === "cancelled"
      ? "Called off"
      : status === "failed"
        ? "It didn’t work"
        : "Still going";
  return (
    <li>
      <Go
        to={`/case/${id}`}
        className="poster"
        style={{ background: `linear-gradient(${sky.join()})`, color: onSky }}
      >
        <h2>{title}</h2>
        <p className="where">{host}</p>
        {headline && <p>{headline}</p>}
        <time dateTime={new Date(createdAt).toISOString()}>{DAY.format(createdAt)}</time>
        {picture && <img src={`/api/cases/${id}/media/${picture}`} alt="" loading="lazy" />}
      </Go>
    </li>
  );
}
