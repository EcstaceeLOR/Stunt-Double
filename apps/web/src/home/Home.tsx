import { PRODUCT_NAME, TAGLINE } from "@stunt-double/shared/product";
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type SubmitEvent,
} from "react";
import type { ShowTime } from "../design/palette.ts";
import { startShow, type Show } from "../show/show.ts";
import { rideTo, stopRiding } from "./ride-to.ts";
import { SCENES } from "./story.ts";
import "./home.css";

const calmQuery = "(prefers-reduced-motion: reduce)";

export function Home({ show, onShow }: { show: ShowTime; onShow: (show: ShowTime) => void }) {
  const ride = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const cue = useRef<HTMLButtonElement>(null);
  const running = useRef<Show>(null);
  const firstShow = useRef(show);
  const [note, setNote] = useState<"empty" | "closed">();

  useEffect(() => {
    const [track, stage, panels] = [ride.current, canvas.current, words.current];
    if (!track || !stage || !panels) return;
    const calm = matchMedia(calmQuery);
    const begin = (): void => {
      running.current?.stop();
      running.current = startShow({
        canvas: stage,
        show: firstShow.current,
        calm: calm.matches,
        progress: () => {
          const { top, height } = track.getBoundingClientRect();
          const far = height - stage.clientHeight;
          return far > 0 ? Math.min(1, Math.max(0, -top / far)) * SCENES.length : 0;
        },
        onMove: (at) => {
          // The words slide past like boards beside the track.
          if (cue.current) cue.current.hidden = at > 3.6;
          for (const [n, panel] of [...panels.children].entries()) {
            const away = n - at;
            (panel as HTMLElement).style.transform =
              `translate3d(${(away * 112).toFixed(3)}%, 0, 0)`;
          }
        },
      });
    };
    begin();
    calm.addEventListener("change", begin);
    return () => {
      calm.removeEventListener("change", begin);
      running.current?.stop();
    };
  }, []);

  useEffect(() => {
    firstShow.current = show;
    running.current?.setShow(show);
  }, [show]);

  useEffect(() => stopRiding, []);

  const rideAll = (): void => {
    if (ride.current)
      rideTo(ride.current.offsetTop + ride.current.offsetHeight - innerHeight, 11_000);
  };
  /** Rides to the scene that has just been given focus, so the keyboard never lands out of sight. */
  const follow = (event: FocusEvent<HTMLDivElement>): void => {
    const [track, stage] = [ride.current, canvas.current];
    if (!track || !stage) return;
    const scene = [...event.currentTarget.children].findIndex((panel) =>
      panel.contains(event.target),
    );
    const screen = (track.offsetHeight - stage.clientHeight) / SCENES.length;
    const to = track.offsetTop + scene * screen;
    if (Math.abs(to - scrollY) > screen / 2) rideTo(to, 1600);
  };
  const send = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!box.current?.value.trim()) {
      setNote("empty");
      box.current?.focus();
      return;
    }
    setNote("closed");
    running.current?.flip();
  };
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };

  return (
    <>
      <header className="top">
        <span className="wordmark">{PRODUCT_NAME}</span>
        <button
          type="button"
          className="switch"
          onClick={() => onShow(show === "day" ? "night" : "day")}
        >
          {show === "day" ? "Night show" : "Day show"}
        </button>
      </header>
      <main>
        <section className="ride" ref={ride} aria-label="What the Double does">
          <div className="stage">
            <canvas ref={canvas} aria-hidden="true" />
            <div className="words" ref={words} onFocus={follow}>
              <div className="panel">
                <h1>
                  {TAGLINE.split(" ").map((word, n) => (
                    <span key={word} style={{ animationDelay: `${(n * 0.07).toFixed(2)}s` }}>
                      {word}{" "}
                    </span>
                  ))}
                </h1>
                <p className="intro">
                  Paste a message you’re not sure about. Our Double taps the link for you and films
                  what happens.
                </p>
                <form onSubmit={send} noValidate>
                  <textarea
                    id="message"
                    ref={box}
                    rows={1}
                    aria-label="Message or link"
                    aria-describedby="message-note"
                    aria-invalid={note === "empty"}
                    placeholder="Paste the message or link"
                    onKeyDown={sendOnEnter}
                    onChange={() => setNote(undefined)}
                  />
                  <button className="go">Send the Double</button>
                </form>
                <div id="message-note" className="note" role="status">
                  {note === "empty" && <p>Paste the message or link first.</p>}
                  {note === "closed" && (
                    <p>
                      The Double can’t take real links yet, so nothing was sent.{" "}
                      <button type="button" onClick={rideAll}>
                        See what it will do
                      </button>
                    </p>
                  )}
                </div>
              </div>
              {SCENES.map((scene, n) => (
                <div className="panel" key={scene.title}>
                  <h2>{scene.title}</h2>
                  <p>{scene.text}</p>
                  {n === SCENES.length - 1 && (
                    <button
                      type="button"
                      className="go"
                      onClick={() => box.current?.focus({ preventScroll: true })}
                    >
                      Check a message
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button type="button" className="cue" ref={cue} onClick={rideAll}>
              Ride along
            </button>
          </div>
        </section>
      </main>
      <footer className="foot">
        <p>
          If the Double finds nothing bad, it says exactly that. It never promises that a link is
          safe.
        </p>
      </footer>
    </>
  );
}
