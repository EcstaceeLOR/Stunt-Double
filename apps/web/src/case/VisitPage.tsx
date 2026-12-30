import type { SharedVisit } from "@stunt-double/shared";
import { PRODUCT_NAME } from "@stunt-double/shared/product";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { voiceOf } from "../api.ts";
import { Foot } from "../design/Foot.tsx";
import { inMood, type Mood, type ShowTime } from "../design/palette.ts";
import { Top } from "../design/Top.tsx";
import { NextSteps } from "../help/NextSteps.tsx";
import { Arena } from "./Arena.tsx";
import { BigScreen } from "./BigScreen.tsx";
import { framesOf, type Frame } from "./frames.ts";
import { moodOf, type Headline } from "./headline.ts";
import { Narrator } from "./narrator.ts";
import { Player } from "./Player.tsx";
import { Gone, Reasons } from "./Reasons.tsx";
import { useSound } from "./sound.ts";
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
  const [sound, turnSound] = useSound();
  const voice = useRef<ReturnType<typeof voiceOf>>(undefined);
  const getVoice = useCallback(() => (voice.current ??= voiceOf(from)), [from]);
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
    narrator.unlock();
    if (picked === undefined || at === frames.length - 1) setPicked(0);
    setPlaying(true);
  };
  const jumpTo = (to: number): void => {
    pick(to);
    stage.current?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <>
      <Top show={show} onShow={onShow} home />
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
            <h1 key={over ? title : "live"} aria-live="polite">
              {title}
            </h1>
            {text && <p>{text}</p>}
            {address && <p className="address">{address}</p>}
            {children}
          </div>
          <Loot frame={frame} bad={bad} />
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
                onSound={turnSound}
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
            <Gone run={run}>{end}</Gone>
          </>
        )}
      </main>
      {over && <Foot />}
    </>
  );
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

/** The way to the help for people who fell for it before they came here. */
export function AlreadyGave() {
  return (
    <button
      type="button"
      className="plain"
      onClick={() => document.getElementById("next")?.scrollIntoView({ behavior: "smooth" })}
    >
      I already gave them something
    </button>
  );
}
