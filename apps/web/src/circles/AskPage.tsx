import type { Circle } from "@stunt-double/shared/circle";
import { useEffect, useState, type SubmitEvent } from "react";
import { Foot } from "../design/Foot.tsx";
import { Go } from "../design/Go.tsx";
import type { ShowTime } from "../design/palette.ts";
import { useTitle } from "../design/title.ts";
import { Top } from "../design/Top.tsx";
import { goTo } from "../route.ts";
import { myCircles, showCircle } from "./circles-api.ts";
import "../visits/visits.css";
import "./circles.css";

interface PageProps {
  id: string;
  show: ShowTime;
  onShow: (show: ShowTime) => void;
}

/** Shows one visit to one circle. */
export function AskPage({ id, show, onShow }: PageProps) {
  useTitle("Ask your circle");
  const [mine, setMine] = useState<Circle[]>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    let here = true;
    void myCircles().then((found) => {
      if (!here) return;
      if ("ok" in found) setMine(found.ok);
      else setProblem(found.no);
    });
    return () => {
      here = false;
    };
  }, []);
  const submit = (event: SubmitEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const said = new FormData(event.currentTarget);
    const circle = said.get("circle");
    if (typeof circle !== "string") return;
    const how = { case: id, asks: said.has("asks"), withMessage: said.has("message") };
    void showCircle(circle, how).then((done) => {
      if ("ok" in done) goTo(`/circle/${done.ok.id}`);
      else setProblem(done.no);
    });
  };
  return (
    <>
      <Top show={show} onShow={onShow} home />
      <main className="past circles">
        <h1>Ask your circle</h1>
        <p role="alert" className="problem">
          {problem}
        </p>
        {mine?.length === 0 && (
          <>
            <p>You aren’t in a circle yet. Start one with people you trust.</p>
            <button type="button" className="go" onClick={() => goTo("/circles")}>
              Start a circle
            </button>
          </>
        )}
        {mine && mine.length > 0 && (
          <form className="start" onSubmit={submit}>
            <fieldset className="which">
              <legend>Who should see it?</legend>
              {mine.map((circle, n) => (
                <label className="tick" key={circle.id}>
                  <input type="radio" name="circle" value={circle.id} defaultChecked={n === 0} />
                  <span>
                    {circle.name},{" "}
                    {circle.members.length === 1 ? "only you" : `${circle.members.length} people`}
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="tick">
              <input type="checkbox" name="asks" defaultChecked />
              <span>Ask what they think</span>
            </label>
            <label className="tick">
              <input type="checkbox" name="message" />
              <span>Show them the message I got, too</span>
            </label>
            <p>They always see the film and the verdict. The address stays blurred.</p>
            <div className="all">
              <button className="go">Show them</button>
              <Go className="plain" to={`/case/${id}`}>
                Go back
              </Go>
            </div>
          </form>
        )}
      </main>
      <Foot />
    </>
  );
}
