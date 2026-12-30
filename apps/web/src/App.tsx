import { useLayoutEffect, useState } from "react";
import { CasePage } from "./case/CasePage.tsx";
import { inMood, type Mood } from "./design/palette.ts";
import { paintPage, useShowTime } from "./design/show-time.ts";
import { Home } from "./home/Home.tsx";
import { Owner } from "./owner/Owner.tsx";
import { usePath } from "./route.ts";
import { Shared } from "./share/SharedPage.tsx";
import { SharePage } from "./share/SharePage.tsx";
import { Privacy } from "./visits/Privacy.tsx";
import { Visits } from "./visits/Visits.tsx";

export function App() {
  const [show, setShow] = useShowTime();
  const [mood, setMood] = useState<Mood>("ordinary");
  const path = usePath();
  const [, page, id, more] = /^\/(case|s)\/([\w-]+)(\/share)?\/?$/.exec(path) ?? [];
  const colours = inMood(id ? mood : "ordinary", show);
  // Before the first paint, so the page never flashes the wrong colours.
  useLayoutEffect(() => {
    paintPage(colours, show);
  }, [colours, show]);

  const look = { show, onShow: setShow, onMood: setMood };
  if (id && page === "s") return <Shared key={path} from={`/shared/${id}`} {...look} />;
  if (id && more) return <SharePage key={path} id={id} {...look} />;
  if (id) return <CasePage key={path} id={id} {...look} />;
  if (path === "/visits") return <Visits show={show} onShow={setShow} />;
  if (path === "/owner") return <Owner show={show} onShow={setShow} />;
  if (path === "/privacy") return <Privacy show={show} onShow={setShow} />;
  return <Home show={show} onShow={setShow} />;
}
