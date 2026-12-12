// Lets node run the sources as written: "./core" -> "./core.ts".
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, next) => next(!c.parentURL?.includes("node_modules") && /^\.\.?\//.test(s) && !/\.\w+$/.test(s) ? s + ".ts" : s, c) });
