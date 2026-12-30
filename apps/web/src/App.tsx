import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CasePage } from "./case/CasePage.tsx";
import { AskPage } from "./circles/AskPage.tsx";
import { CirclesPage } from "./circles/CirclesPage.tsx";
import { CircleVisitPage } from "./circles/CircleVisitPage.tsx";
import { JoinPage } from "./circles/JoinPage.tsx";
import { inMood, type Mood } from "./design/palette.ts";
import { paintPage } from "./design/paint.ts";
import { useCalm, useSetting, useShowTime } from "./design/settings.ts";
import { Home } from "./home/Home.tsx";
import { Owner } from "./owner/Owner.tsx";
import { Phone } from "./phone/Phone.tsx";
import "./design/simple.css";
import { usePath } from "./route.ts";
import { SettingsPage } from "./settings/SettingsPage.tsx";
import { Shared } from "./share/SharedPage.tsx";
import { SharePage } from "./share/SharePage.tsx";
import { TakedownPage } from "./takedown/TakedownPage.tsx";
import { Privacy } from "./visits/Privacy.tsx";
import { Visits } from "./visits/Visits.tsx";

export function App() {
  const [show, setShow] = useShowTime();
  const [mood, setMood] = useState<Mood>("ordinary");
  const path = usePath();
  const [, page, id, more] =
    /^\/(case|s|circle|join)\/([\w-]+)(\/share|\/report|\/circle)?\/?$/.exec(path) ?? [];
  const colours = inMood(id ? mood : "ordinary", show);
  // Before the first paint, so the page never flashes the wrong colours.
  useLayoutEffect(() => {
    paintPage(colours, show);
  }, [colours, show]);
  const calm = useCalm();
  useLayoutEffect(() => {
    document.documentElement.dataset["motion"] = calm ? "less" : "full";
  }, [calm]);
  const simple = useSetting("view") === "simple";
  useLayoutEffect(() => {
    document.documentElement.dataset["view"] = simple ? "simple" : "full";
    // The first page measures itself again.
    dispatchEvent(new Event("resize"));
  }, [simple]);

  // A new page starts at its title, also for people who don’t see it change.
  const before = useRef(path);
  useEffect(() => {
    if (before.current === path) return;
    before.current = path;
    const title = document.querySelector("h1");
    if (!title) return;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }, [path]);

  const look = { show, onShow: setShow, onMood: setMood };
  if (id && page === "s") return <Shared key={path} from={`/shared/${id}`} {...look} />;
  if (id && page === "circle") return <CircleVisitPage key={path} id={id} {...look} />;
  if (id && page === "join") return <JoinPage key={path} code={id} show={show} onShow={setShow} />;
  if (id && more === "/circle") return <AskPage key={path} id={id} show={show} onShow={setShow} />;
  if (id && more === "/report")
    return <TakedownPage key={path} id={id} show={show} onShow={setShow} />;
  if (id && more) return <SharePage key={path} id={id} {...look} />;
  if (id) return <CasePage key={path} id={id} {...look} />;
  if (path === "/visits") return <Visits show={show} onShow={setShow} />;
  if (path === "/circles") return <CirclesPage show={show} onShow={setShow} />;
  if (path === "/owner") return <Owner show={show} onShow={setShow} />;
  if (path === "/phone") return <Phone show={show} onShow={setShow} />;
  if (path === "/settings") return <SettingsPage show={show} onShow={setShow} />;
  if (path === "/privacy") return <Privacy show={show} onShow={setShow} />;
  return <Home show={show} onShow={setShow} />;
}
