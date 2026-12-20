import { tuning } from "./tuning";
import { gateway } from "./gateway";
import { commerce } from "./commerce";
import { ops } from "./ops";
import { talent } from "./talent";
import { Registry } from "./core";
import { rag } from "./rag";
export const registry = new Registry()
  .register("PRJ-01", rag)
  .register("PRJ-02", talent)
  .register("PRJ-03", ops)
  .register("PRJ-04", commerce)
  .register("PRJ-05", tuning)
  .register("PRJ-06", gateway);
