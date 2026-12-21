import { vault } from "@/runtime/storage";
import { appendEvent, emptyJournal, journalSchema, mergeJournal, type LearningEvent, type LearningJournal } from "./model";

const KEY = "learning-journal-v1";
const CHANGE = "nexus-learning-change";

export async function readJournal(): Promise<LearningJournal> {
  return journalSchema.parse((await vault<LearningJournal>(KEY)) ?? emptyJournal());
}
function announce() {
  window.dispatchEvent(new Event(CHANGE));
  try { const channel = new BroadcastChannel(CHANGE); channel.postMessage("changed"); channel.close(); } catch { /* same-tab notifications remain available */ }
}
export async function recordEvent(event: LearningEvent) {
  await vault<LearningJournal>(KEY, (old) => appendEvent(journalSchema.parse(old ?? emptyJournal()), event));
  announce();
}
export async function importJournal(data: unknown) {
  const parsed = journalSchema.parse(data);
  await vault<LearningJournal>(KEY, (old) => mergeJournal(journalSchema.parse(old ?? emptyJournal()), parsed));
  announce();
}
export async function clearJournal() {
  await vault<LearningJournal>(KEY, () => emptyJournal());
  announce();
}
export function subscribeJournal(refresh: () => void) {
  window.addEventListener(CHANGE, refresh);
  let channel: BroadcastChannel | undefined;
  try { channel = new BroadcastChannel(CHANGE); channel.onmessage = refresh; } catch { /* not supported */ }
  return () => { window.removeEventListener(CHANGE, refresh); channel?.close(); };
}
