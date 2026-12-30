import type { CaseView } from "@stunt-double/shared";
import { practiceSite } from "@stunt-double/shared/practice";
import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { useEffect, useMemo, useRef, useState } from "react";
import { act, isOver, send, watchCase } from "../api.ts";
import { inMood, type Mood, type ShowTime } from "../design/palette.ts";
import { Foot } from "../design/Foot.tsx";
import { Top } from "../design/Top.tsx";
import { NextSteps } from "../help/NextSteps.tsx";
import { goTo } from "../route.ts";
import { Arena } from "./Arena.tsx";
import { BigScreen } from "./BigScreen.tsx";
import { framesOf, holdFor, type Frame } from "./frames.ts";
import { headlineOf, moodOf, STAGES, stagesDone, type Headline } from "./headline.ts";
import { Player } from "./Player.tsx";
import { Gone, Reasons } from "./Reasons.tsx";
import "./case.css";

interface CasePageProps {
  id: string;
  show: ShowTime;
  onShow: (show: ShowTime) => void;
  onMood: (mood: Mood) => void;
}

const LOADING: Headline = { title: "Finding your visit.", text: null };
const MISSING: Headline = {
  title: "There’s no visit here.",
  text: "Check that you copied the whole address, or start a new one.",
};

export function CasePage({ id, show, onShow, onMood }: CasePageProps) {
  const [view, setView] = useState<CaseView>();
  const [missing, setMissing] = useState(false);
  const [online, setOnline] = useState(true);
  const stage = useRef<HTMLElement>(null);

  useEffect(
    () =>
      watchCase(id, {
        onView: setView,
        onMissing: () => setMissing(true),
        onLine: setOnline,
      }),
    [id],
  );

  const run = view?.runs.at(-1);
  const frames = useMemo(() => framesOf(id, run), [id, run]);
  const over = view !== undefined && isOver(view);
  const watching = over && frames.length > 0;
  const turn = frames.findIndex((frame) => frame.id === view?.verdict?.turningPoint);
  const mood = view ? moodOf(view) : "ordinary";
  const { title, text } = missing ? MISSING : view ? headlineOf(view) : LOADING;

  // Until someone moves it, the replay rests on the moment that matters most.
  const [picked, setPicked] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const rest = turn === -1 ? frames.length - 1 : turn;
  const at = over ? Math.min(picked ?? rest, frames.length - 1) : frames.length - 1;
  const frame = frames[at];

  useEffect(() => {
    if (!playing || !frame) return;
    const timer = setTimeout(() => {
      if (at + 1 < frames.length) setPicked(at + 1);
      else setPlaying(false);
    }, holdFor(frame));
    return () => clearTimeout(timer);
  }, [playing, at, frame, frames.length]);

  useEffect(() => onMood(mood), [mood, onMood]);
  useEffect(() => () => onMood("ordinary"), [onMood]);
  useEffect(() => {
    document.title = `${title.replace(/\.$/, "")} | ${PRODUCT_NAME}`;
    return () => {
      document.title = `${PRODUCT_NAME}: it gets scammed so you don’t`;
    };
  }, [title]);

  const pick = (to: number): void => {
    setPlaying(false);
    setPicked(to);
  };
  const play = (): void => {
    if (playing) {
      setPlaying(false);
      return;
    }
    if (picked === undefined || at === frames.length - 1) setPicked(0);
    setPlaying(true);
  };
  const jumpTo = (to: number): void => {
    pick(to);
    stage.current?.scrollIntoView({ behavior: "smooth" });
  };

  const riding = view?.status === "running" || playing;
  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main>
        <section className="arena" ref={stage}>
          <Arena
            colours={inMood(mood, show)}
            show={show}
            act={riding ? "riding" : over ? "done" : "waiting"}
            jumps={over ? (picked ?? 0) : frames.length}
          />
          <div className={over ? "say verdict" : "say"}>
            <h1 key={over ? title : "live"} aria-live="polite">
              {title}
            </h1>
            {text && <p>{text}</p>}
            {view && view.link.decision !== "refuse" && (
              <p className="address">
                {view.link.host}
                {practiceSite(view.link.url) && ", one of our own traps"}
              </p>
            )}
            {!online && !over && (
              <p className="offline">The connection dropped. This catches up when it’s back.</p>
            )}
            <Actions id={id} view={view} missing={missing} />
          </div>
          <Loot frame={frame} bad={mood === "scam" || mood === "very_suspicious"} />
          {!missing && <BigScreen frame={frame} />}
          <div className="strip">
            {watching ? (
              <Player
                frames={frames}
                at={at}
                turn={turn}
                playing={playing}
                onPlay={play}
                onPick={pick}
              />
            ) : (
              view && !over && view.status !== "awaiting_confirmation" && <Stages view={view} />
            )}
          </div>
        </section>
        {view?.verdict && (
          <>
            <Reasons view={view} frames={frames} onJump={jumpTo} />
            <NextSteps
              outcome={view.verdict.outcome}
              asked={frames.flatMap(({ requested }) => requested)}
              country={run?.persona?.country}
            />
            <Gone view={view} />
          </>
        )}
      </main>
      {(over || missing) && <Foot />}
    </>
  );
}

function Actions({
  id,
  view,
  missing,
}: {
  id: string;
  view: CaseView | undefined;
  missing: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const again = async (url: string): Promise<void> => {
    setBusy(true);
    const sent = await send(url);
    if (sent.to === "case") goTo(`/case/${sent.id}`);
    else setBusy(false);
  };
  if (view?.verdict && ["scam", "very_suspicious"].includes(view.verdict.outcome))
    return (
      <div className="actions">
        <button
          type="button"
          className="plain"
          onClick={() => document.getElementById("next")?.scrollIntoView({ behavior: "smooth" })}
        >
          I already gave them something
        </button>
      </div>
    );
  if (missing || view?.status === "cancelled")
    return (
      <div className="actions">
        <button type="button" className="go" onClick={() => goTo("/")}>
          Check a message
        </button>
      </div>
    );
  if (view?.status === "failed")
    return (
      <div className="actions">
        <button type="button" className="go" disabled={busy} onClick={() => void again(view.url)}>
          Try again
        </button>
      </div>
    );
  if (view?.status === "awaiting_confirmation")
    return (
      <div className="actions">
        <button type="button" className="go" onClick={() => void act(id, "confirm")}>
          Send the Double anyway
        </button>
        <button type="button" className="plain" onClick={() => void act(id, "cancel")}>
          Leave it alone
        </button>
      </div>
    );
  return null;
}

/** What the page has got out of the Double so far. */
function Loot({ frame, bad }: { frame: Frame | undefined; bad: boolean }) {
  if (!frame || frame.taken.length === 0) return null;
  return (
    <aside className="loot">
      <h2>{bad ? "They’d have this now" : "Handed over so far"}</h2>
      <ul>
        {frame.taken.map(({ item, name, answer }) => (
          <li key={item}>
            <b>{name}</b>
            {answer && <span>{answer}</span>}
          </li>
        ))}
      </ul>
    </aside>
  );
}

function Stages({ view }: { view: CaseView }) {
  const done = stagesDone(view);
  const [stopping, setStopping] = useState(false);
  return (
    <>
      <ol className="stages">
        {STAGES.map((name, n) => (
          <li
            key={name}
            className={n < done ? "done" : n === done ? "now" : ""}
            {...(n === done ? { "aria-current": "step" as const } : {})}
          >
            {name}
          </li>
        ))}
      </ol>
      {view.status !== "analysing" && (
        <button
          type="button"
          className="plain"
          disabled={stopping}
          onClick={() => {
            setStopping(true);
            void act(view.id, "cancel");
          }}
        >
          {stopping ? "Calling it off" : "Call it off"}
        </button>
      )}
    </>
  );
}
