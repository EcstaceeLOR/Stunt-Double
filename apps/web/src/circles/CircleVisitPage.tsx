import type { CircleVisit } from "@stunt-double/shared/circle";
import { OUTCOME_NAMES } from "@stunt-double/shared/words";
import { useCallback, useEffect, useState, type SubmitEvent } from "react";
import { AlreadyGave, VisitPage, type Look } from "../case/VisitPage.tsx";
import { Go } from "../design/Go.tsx";
import { goTo } from "../route.ts";
import { Delete } from "../visits/Delete.tsx";
import { answer, circleVisit, takeDown } from "./circles-api.ts";
import "../visits/visits.css";
import "./circles.css";

/** A visit that somebody in a circle showed the others, with what they say about it. */
export function CircleVisitPage({ id, ...look }: Look & { id: string }) {
  const [found, setFound] = useState<CircleVisit | "gone">();
  const load = useCallback(async (): Promise<void> => {
    const asked = await circleVisit(id);
    setFound("ok" in asked ? asked.ok : "gone");
  }, [id]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (found === undefined || found === "gone")
    return (
      <VisitPage
        {...look}
        headline={
          found
            ? {
                title: "There’s nothing here.",
                text: "It was taken down, or it’s for a circle you aren’t in.",
              }
            : { title: "Getting the film.", text: null }
        }
        visit={undefined}
        from=""
        address={null}
        over={found !== undefined}
      >
        {found && (
          <div className="actions">
            <Go className="go" to="/circles">
              Your circles
            </Go>
          </div>
        )}
      </VisitPage>
    );

  const { circle, from, asks, message, answers, visit } = found;
  const { verdict } = visit;
  const bad = verdict && ["scam", "very_suspicious"].includes(verdict.outcome);
  return (
    <VisitPage
      {...look}
      headline={{
        title: verdict ? `${OUTCOME_NAMES[verdict.outcome]}.` : "No verdict.",
        text: verdict?.headline ?? null,
      }}
      visit={visit}
      from={`/circles/visits/${id}`}
      address={`${visit.address}, shown to ${circle} by ${from ?? "you"}`}
      over
      others={
        <section className="reasons talk">
          <h2>{asks && from ? `What do you tell ${from}?` : "What the circle says"}</h2>
          {message && (
            <blockquote>
              <p translate="no">{message}</p>
              <footer>
                {from
                  ? `This is the message ${from} got. Don’t open its link.`
                  : "This is the message you got. Don’t open its link."}
              </footer>
            </blockquote>
          )}
          <ul>
            {answers.map((one) => (
              <li key={one.at}>
                {one.from ? <b translate="no">{one.from}</b> : <b>You</b>}{" "}
                <span translate="no">{one.text}</span>
              </li>
            ))}
          </ul>
          {answers.length === 0 && <p className="film-note">Nobody has said anything yet.</p>}
          <Say
            onSay={async (text) => {
              const done = await answer(id, text);
              if ("ok" in done) await load();
              return "no" in done ? done.no : "";
            }}
          />
        </section>
      }
      end={
        from === null && (
          <Delete
            label="Take it down"
            sure="Take it down? The visit itself stays in your visits."
            button="Take it down"
            onDelete={async () => {
              const done = await takeDown(id);
              if ("ok" in done) goTo("/circles");
              return "ok" in done;
            }}
          />
        )
      }
    >
      <div className="actions">
        {bad && <AlreadyGave />}
        <Go className="plain" to="/circles">
          Your circles
        </Go>
      </div>
    </VisitPage>
  );
}

function Say({ onSay }: { onSay: (text: string) => Promise<string> }) {
  const [problem, setProblem] = useState("");
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const form = event.currentTarget;
    const text = new FormData(form).get("text");
    if (typeof text !== "string" || !text.trim()) return;
    void onSay(text.trim()).then((said) => {
      setProblem(said);
      if (!said) form.reset();
    });
  };
  return (
    <form onSubmit={submit}>
      <label>
        Say something
        <textarea name="text" rows={2} maxLength={500} required />
      </label>
      <button className="plain">Send it to the circle</button>
      <p role="alert">{problem}</p>
    </form>
  );
}
