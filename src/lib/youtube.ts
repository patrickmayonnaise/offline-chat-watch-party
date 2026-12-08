export interface QueueItem {
  id: string;
  videoId: string;
  title: string;
  requester: string;
}

const YT_URL_PATTERN =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;

const COMMAND_PATTERN = /^!(?:r|request)\s+/i;

export function extractYouTubeId(text: string): string | null {
  const match = text.match(YT_URL_PATTERN);
  return match ? match[1] : null;
}

export function isRequestCommand(text: string): boolean {
  return COMMAND_PATTERN.test(text.trim());
}

export function parseRequest(text: string): string | null {
  if (!isRequestCommand(text)) return null;
  return extractYouTubeId(text);
}

export async function fetchVideoTitle(videoId: string): Promise<string> {
  try {
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${videoId}`,
      )}`,
    );
    if (!res.ok) throw new Error(`noembed responded ${res.status}`);
    const data: unknown = await res.json();
    if (
      data &&
      typeof data === 'object' &&
      'title' in data &&
      typeof (data as { title: unknown }).title === 'string' &&
      (data as { title: string }).title.length > 0
    ) {
      return (data as { title: string }).title;
    }
    throw new Error('no title in response');
  } catch {
    return 'Untitled video';
  }
}

let apiPromise: Promise<void> | null = null;

export function loadYouTubeIframeApi(): Promise<void> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<void>((resolve) => {
    if (window.YT?.Player) {
      resolve();
      return;
    }
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(script);
  });
  return apiPromise;
}
