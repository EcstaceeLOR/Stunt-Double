// Prints the link that opens the owner's page of the site on Fly. Whoever has the link is the owner,
// so keep it to yourself.
//   npm run fly:owner
import { HOME, SpritesApi } from "@stunt-double/shared/sprites";
import { borrowPass } from "./pass.ts";

const api = new SpritesApi({ token: await borrowPass() });
const [home, key] = await Promise.all([
  api.sprite(HOME.name),
  api.run(HOME.name, "cat /home/sprite/data/owner-key"),
]);
if (!home) throw new Error("There is no Home yet. Run npm run fly:home first.");
// What comes after the # is never sent to a server, so the key is in no log on the way.
console.log(new URL(`/owner#${key.trim()}`, home.url).href);
