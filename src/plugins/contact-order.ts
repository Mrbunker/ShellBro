import { startBackgroundRefresh } from "../host/background-refresh.ts";
import type { ThemeContext, ThemeMountContext } from "../types.ts";

export function sortContactsByTime<T extends { minutesAgo: number }>(
  contacts: T[],
) {
  return contacts
    .map((contact, index) => ({ contact, index }))
    .sort(
      (a, b) =>
        a.contact.minutesAgo - b.contact.minutesAgo || a.index - b.index,
    )
    .map(({ contact }) => contact);
}

type ContactTime = { minutesAgo: number; timestamp: number };
type Timeline = {
  context: ThemeContext;
  times: Map<string, ContactTime>;
};
const timelines = new WeakMap<HTMLElement, Timeline>();

export function refreshContactTimes<
  T extends { id: string; minutesAgo: number },
>(contactsInDisplayOrder: T[], now = Date.now(), random = Math.random) {
  const shuffled = [...contactsInDisplayOrder];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  if (
    shuffled.length > 1 &&
    shuffled.every(
      (contact, index) => contact === contactsInDisplayOrder[index],
    )
  ) {
    shuffled.push(shuffled.shift()!);
  }

  const ages = sortContactsByTime(contactsInDisplayOrder);
  let age = -1;
  return new Map(
    shuffled.map((contact, index) => {
      // Distinct minute slots keep the shuffled order visible even with tied ages.
      age = Math.max(ages[index].minutesAgo, age + 1);
      return [
        contact.id,
        { minutesAgo: contact.minutesAgo, timestamp: now - age * 60_000 },
      ] as const;
    }),
  );
}

export function timedContacts(context: ThemeContext, root?: HTMLElement) {
  const timeline = root && timelines.get(root);
  if (timeline) timeline.context = context;
  return context.contacts
    .map((contact) => {
      const time = timeline ? timeline.times.get(contact.id) : undefined;
      const timestamp =
        time?.minutesAgo === contact.minutesAgo
          ? time.timestamp
          : context.sdk.minutesAgo(contact.minutesAgo);
      return { ...contact, timestamp };
    })
    .sort((a, b) => b.timestamp - a.timestamp);
}

export function mountContactRefresh(
  { root, context, signal }: ThemeMountContext,
  render: (root: HTMLElement, context: ThemeContext) => void,
) {
  const timeline: Timeline = { context, times: new Map() };
  timelines.set(root, timeline);
  const stop = startBackgroundRefresh(() => {
    if (root.ownerDocument.body.classList.contains("resizing")) return;
    timeline.times = refreshContactTimes(timedContacts(timeline.context, root));
    render(root, timeline.context);
  }, signal);
  return () => {
    stop();
    timelines.delete(root);
  };
}
