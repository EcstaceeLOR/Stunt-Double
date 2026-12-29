import { useShowTime } from "./design/show-time.ts";
import { Home } from "./home/Home.tsx";

export function App() {
  const [show, setShow] = useShowTime();
  return <Home show={show} onShow={setShow} />;
}
