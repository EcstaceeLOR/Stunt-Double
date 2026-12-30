import { useLayoutEffect, useState } from "react";
import { CasePage } from "./case/CasePage.tsx";
import { inMood, type Mood } from "./design/palette.ts";
import { paintPage, useShowTime } from "./design/show-time.ts";
import { Home } from "./home/Home.tsx";
import { usePath } from "./route.ts";

export function App() {
  const [show, setShow] = useShowTime();
  const [mood, setMood] = useState<Mood>("ordinary");
  const id = /^\/case\/([\w-]+)\/?$/.exec(usePath())?.[1];
  const colours = inMood(id ? mood : "ordinary", show);
  // Before the first paint, so the page never flashes the wrong colours.
  useLayoutEffect(() => {
    paintPage(colours, show);
  }, [colours, show]);

  if (id) return <CasePage key={id} id={id} show={show} onShow={setShow} onMood={setMood} />;
  return <Home show={show} onShow={setShow} />;
}
