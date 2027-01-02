import { MOST_READS, type Reading } from "./model";
import { readTogether } from "./trip";

interface Waiting extends Reading { answer: Promise<unknown>; land: (value: unknown) => void; fail: (reason: unknown) => void }

let waiting: Waiting[] = [], away = false;

const same = (one: readonly unknown[], other: readonly unknown[]) => one.length === other.length && one.every((value, index) => Object.is(value, other[index]));

/**
 * Asks the server for something, together with whatever else is asked for at the same time. Next sends the Server Actions of a
 * tab one after another, so a screen that asks for ten things would wait for ten trips. What is asked for while a trip is away
 * goes in the next one. Only for readings: a write is called as always, and keeps its order.
 */
export function together<A extends unknown[], R>(action: (...args: A) => Promise<R>, ...args: A): Promise<R> {
  const twin = waiting.find(one => one.action === (action as unknown) && same(one.args, args));
  if (twin) return twin.answer as Promise<R>;
  let land!: Waiting["land"], fail!: Waiting["fail"];
  const answer = new Promise<unknown>((resolve, reject) => { land = resolve; fail = reject; });
  waiting.push({ action: action as unknown as Reading["action"], args: args as unknown as never[], answer, land, fail });
  if (!away && waiting.length === 1) queueMicrotask(leave);
  return answer as Promise<R>;
}

/** A trip that takes longer than this holds nobody else: what waits goes on its own, as it always did. */
export const HOLD_MS = 1500;

/**
 * The server refuses a whole trip when one of its readings is unknown to the page it is sent from: it was asked for by the page
 * before, just as the user left it. One by one Next takes each to its own page, and only the lost one is lost.
 */
const alone = ({ action, args, land, fail }: Waiting) => void action(...args).then(land, fail);

async function leave() {
  if (away || !waiting.length) return;
  const trip = waiting.slice(0, MOST_READS);
  waiting = waiting.slice(MOST_READS);
  away = true;
  let held = true;
  const next = () => { if (!held) return; held = false; away = false; void leave(); };
  const timer = setTimeout(next, HOLD_MS);
  try {
    // Alone, it goes as it always did.
    if (trip.length === 1) trip[0].land(await trip[0].action(...trip[0].args));
    else {
      const landed = await readTogether(trip.map(({ action, args }) => ({ action, args }))).catch((reason: unknown) => {
        if (reason instanceof TypeError) throw reason; // There is no connection: one by one would not arrive either.
        return null;
      });
      if (!landed) { for (const one of trip) alone(one); return; }
      trip.forEach((one, index) => { const answer = landed[index]; if (answer?.ok) one.land(answer.value); else one.fail(new Error("The reading failed")); });
    }
  } catch (reason) {
    for (const one of trip) one.fail(reason);
  } finally {
    clearTimeout(timer);
    next();
  }
}
