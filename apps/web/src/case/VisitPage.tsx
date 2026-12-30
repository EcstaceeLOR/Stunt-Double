import type { SharedVisit } from "@stunt-double/shared";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { voiceOf } from "../api.ts";
import { isEnglish } from "../words/language.ts";
import { Foot } from "../design/Foot.tsx";
import { inMood, type Mood, type ShowTime } from "../design/palette.ts";
import { bringIntoView, isCalm, setSetting, useSetting } from "../design/settings.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { NextSteps } from "../help/NextSteps.tsx";
import { Arena } from "./Arena.tsx";
import { BigScreen } from "./BigScreen.tsx";
import { framesOf, type Frame } from "./frames.ts";
import { moodOf, type Headline } from "./headline.ts";
import { Narrator } from "./narrator.ts";
import { Player } from "./Player.tsx";
import { Gone, Reasons } from "./Reasons.tsx";
import "./case.css";

export interface Look {
  show: ShowTime;
  onShow: (show: ShowTime) => void;
  onMood: (mood: Mood) => void;
}

interface VisitPageProps extends Look {
  headline: Headline;
  /** What there is of the visit so far. */
  visit: Pick<SharedVisit, "runs" | "signals" | "verdict"> | undefined;
  /** Where it is on the server, with its pictures and its voice. */
  from: string;
  /** Where the Double went, to read and never to click. */
  address: string | null;
  over: boolean;
  riding?: boolean;
  /** Under the headline. */
  children?: ReactNode;
  /** On the ground, while there is no film to play. */
  progress?: ReactNode;
  /** After the help, for what can be done for others. */
  others?: ReactNode;
  /** At the very end, once the Double is gone. */
  end?: ReactNode;
}

/** The arena, the film and the verdict. The same for whoever sent the Double and whoever is shown it. */
export function VisitPage({
  headline: { title, text },
  visit,
  from,
  address,
  over,
  riding = false,
  children,
  progress,
  others,
  end,
  show,
  onShow,
  onMood,
}: VisitPageProps) {
  const stage = useRef<HTMLElement>(null);
  const run = visit?.runs.at(-1);
  const verdict = visit?.verdict;
  const frames = useMemo(() => framesOf(from, run, verdict), [from, run, verdict]);
  const watching = over && frames.length > 0;
  const turn = frames.findIndex((frame) => frame.id === verdict?.turningPoint);
  const mood = moodOf({ verdict: verdict ?? null });
  const bad = mood === "scam" || mood === "very_suspicious";

  // Until someone moves it, the replay rests on the moment that matters most.
  const [picked, setPicked] = useState<number>();
  const [playing, setPlaying] = useState(false);
  const rest = turn === -1 ? frames.length - 1 : turn;
  const at = over ? Math.min(picked ?? rest, frames.length - 1) : frames.length - 1;
  const frame = frames[at];

  const [narrator] = useState(() => new Narrator());
  const sound = useSetting("film-sound") !== "off";
  const voice = useRef<ReturnType<typeof voiceOf>>(undefined);
  const getVoice = useCallback(
    () => (voice.current ??= isEnglish ? voiceOf(from) : Promise.resolve([])),
    [from],
  );
  const judged = watching && Boolean(verdict);
  // Asked for early, so that the film can start the moment someone wants to see it.
  useEffect(() => {
    if (judged && sound) void getVoice();
  }, [judged, sound, getVoice]);

  useEffect(() => {
    if (!playing || !frame) return;
    const stop = new AbortController();
    const { signal } = stop;
    const tell = async (): Promise<void> => {
      const clips = sound ? await getVoice() : [];
      // Only ever the voice that says exactly what the caption says.
      const clip = clips.find(({ stepId, said }) => stepId === frame.id && said === frame.line);
      const url = clip && `/api${from}/media/${clip.id}`;
      await narrator.say(frame.line, { sound, clip: url, signal });
      if (signal.aborted) return;
      if (at + 1 < frames.length) setPicked(at + 1);
      else setPlaying(false);
    };
    void tell();
    return () => stop.abort();
  }, [playing, at, frame, frames.length, sound, from, getVoice, narrator]);

  useEffect(() => onMood(mood), [mood, onMood]);
  useEffect(() => () => onMood("ordinary"), [onMood]);
  useTitle(title);

  const pick = (to: number): void => {
    setPlaying(false);
    setPicked(to);
  };
  const play = (): void => {
    if (playing) {
      setPlaying(false);
      return;
    }
    narrator.unlock();
    // On a phone the screen may have been scrolled away from its controls.
    stage.current?.querySelector(".hung")?.scrollIntoView({
      behavior: isCalm() ? "instant" : "smooth",
      block: "nearest",
    });
    if (picked === undefined || at === frames.length - 1) setPicked(0);
    setPlaying(true);
  };
  const jumpTo = (to: number): void => {
    pick(to);
    bringIntoView(stage.current);
    // The keyboard goes along, and a screen reader says what the moment shows.
    stage.current?.querySelector("input")?.focus({ preventScroll: true });
  };

  return (
    <>
      <Top show={show} onShow={onShow} />
      <main>
        <section className="arena" ref={stage}>
          <Arena
            colours={inMood(mood, show)}
            show={show}
            // Confetti for a trap that was found out. Anywhere else it would look like an all-clear.
            act={riding || playing ? "riding" : bad ? "done" : "waiting"}
            jumps={over ? (picked ?? 0) : frames.length}
          />
          <div className={over ? "say verdict" : "say"}>
            <div aria-live="polite" aria-atomic="true">
              <h1>
                <span key={over ? title : "live"}>{title}</span>
              </h1>
              {text && <p>{text}</p>}
            </div>
            {address && <p className="address">{address}</p>}
            {children}
          </div>
          {/* Each step as it happens, and in the film the lines that nobody reads out. */}
          <p className="unseen" role="status">
            {(!over || (playing && !sound)) && frame?.line}
          </p>
          <Loot taken={frame?.taken ?? []} all={frames.at(-1)?.taken ?? []} bad={bad} />
          {visit && <BigScreen frame={frame} />}
          <div className="strip">
            {watching ? (
              <Player
                frames={frames}
                at={at}
                turn={turn}
                playing={playing}
                onPlay={play}
                sound={sound}
                onSound={() => setSetting("film-sound", sound ? "off" : undefined)}
                onPick={pick}
              />
            ) : (
              progress
            )}
          </div>
        </section>
        {verdict && (
          <>
            <Reasons visit={visit} frames={frames} at={at} onJump={jumpTo} />
            <NextSteps
              outcome={verdict.outcome}
              asked={frames.flatMap(({ requested }) => requested)}
              country={run?.persona?.country}
            />
            {others}
            <Gone run={run}>{end}</Gone>
          </>
        )}
      </main>
      {over && <Foot />}
    </>
  );
}

interface LootProps {
  taken: Frame["taken"];
  /** What it has at the end. Each has its place from the start, so the page never jumps. */
  all: Frame["taken"];
  bad: boolean;
}

/** What the page has got out of the Double so far. */
function Loot({ taken, all, bad }: LootProps) {
  if (all.length === 0) return null;
  const has = new Set(taken.map(({ item }) => item));
  return (
    <div className={has.size > 0 ? "loot" : "loot none"}>
      <h2>{bad ? "They’d have this now" : "Handed over so far"}</h2>
      <ul>
        {all.map(({ item, name, answer }) => (
          <li key={item} className={has.has(item) ? "" : "later"}>
            <b>{name}</b>
            {answer && <span>{answer}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The way to the help for people who fell for it before they came here. */
export function AlreadyGave() {
  return (
    <button
      type="button"
      className="plain"
      onClick={() => {
        const next = document.querySelector<HTMLElement>("#next h2");
        bringIntoView(next?.parentElement);
        next?.focus({ preventScroll: true });
      }}
    >
      I already gave them something
    </button>
  );
}
