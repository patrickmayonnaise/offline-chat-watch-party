interface TmiClient {
  connect(): Promise<[string, number]>;
  disconnect(): void;
  on(event: string, callback: (...args: unknown[]) => void): void;
}

interface TmiTags {
  'display-name'?: string;
  username?: string;
}

interface TmiClient {
  connect(): Promise<[string, number]>;
  disconnect(): void;
  on(
    event: 'message',
    callback: (channel: string, tags: TmiTags, message: string, self: boolean) => void,
  ): void;
}

interface TmiClientOptions {
  channels: string[];
}

interface YTPlayerOptions {
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onStateChange?: (event: { data: number }) => void;
  };
}

interface YTPlayer {
  loadVideoById(videoId: string): void;
  stopVideo(): void;
  destroy(): void;
}

interface YTNamespace {
  Player: new (element: HTMLElement | string, options: YTPlayerOptions) => YTPlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

interface Window {
  tmi?: { Client: new (options: TmiClientOptions) => TmiClient };
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
}
