// Pictures are fetched ahead of the step that shows them, so each step opens with its pictures in place.

/** How many load at once. Kept low so the booking's own requests are never left waiting behind them. */
const LANES = 2;

// The browser has a fetched picture ready for any <img> with the same address for as long as its image is kept.
const kept = new Map<string, HTMLImageElement>();
let waiting: string[] = [];
let loading = 0;

const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

const loadNext = () => {
  while (loading < LANES && waiting.length) {
    const url = waiting.shift()!;
    const image = new Image();
    const done = () => {
      loading -= 1;
      loadNext();
    };
    image.onload = done;
    image.onerror = done;
    kept.set(url, image);
    loading += 1;
    image.src = url;
  }
};

/**
 * Fetches pictures in the background, in the order given. A later call goes ahead of whatever is
 * still waiting from an earlier one. Does nothing for a guest whose phone is set to save data.
 */
export function warmPictures(urls: Array<string | null | undefined>) {
  if (typeof Image === "undefined" || savesData()) return;
  // Pictures stored inside the page itself (data: and blob: addresses) have nothing to fetch.
  const wanted = Array.from(new Set(urls)).filter(
    (url): url is string => Boolean(url) && !/^(data|blob):/i.test(url as string) && !kept.has(url as string)
  );
  waiting = [...wanted, ...waiting.filter((url) => !wanted.includes(url))];
  loadNext();
}
