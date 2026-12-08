import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Trash2,
  Forward,
  Link2,
  Loader2,
  Music4,
  Play,
  Radio,
  SquareSlash,
  Users,
} from 'lucide-react';
import {
  fetchVideoTitle,
  loadYouTubeIframeApi,
  parseRequest,
  type QueueItem,
} from '@/lib/youtube';

type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

const SKIP_VOTE_THRESHOLD = 7;

export default function App() {
  const [channelInput, setChannelInput] = useState('erobb221');
  const [activeChannel, setActiveChannel] = useState<string | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [nowPlaying, setNowPlaying] = useState<QueueItem | null>(null);
  const [skipVotes, setSkipVotes] = useState(0);

  const queueRef = useRef<QueueItem[]>([]);
  const nowPlayingRef = useRef<QueueItem | null>(null);
  const skipVotersRef = useRef<Set<string>>(new Set());
  const skipVoteHandlerRef = useRef<() => void>(() => {});
  const seenIdsRef = useRef<Set<string>>(new Set());
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<{
    loadVideoById: (id: string) => void;
    stopVideo: () => void;
    destroy: () => void;
  } | null>(null);
  const playerHostRef = useRef<HTMLDivElement>(null);
  const endedHandlerRef = useRef<() => void>(() => {});

  const setQueueBoth = useCallback((items: QueueItem[]) => {
    queueRef.current = items;
    setQueue(items);
  }, []);

  const setPlaying = useCallback((item: QueueItem | null) => {
    if (nowPlayingRef.current?.id !== item?.id) {
      skipVotersRef.current.clear();
      setSkipVotes(0);
    }
    nowPlayingRef.current = item;
    setNowPlaying(item);
  }, []);

  const playNext = useCallback(() => {
    const next = queueRef.current[0];
    if (!next) {
      setPlaying(null);
      return;
    }
    setQueueBoth(queueRef.current.slice(1));
    setPlaying(next);
  }, [setPlaying, setQueueBoth]);

  useEffect(() => {
    let cancelled = false;
    async function startPlayer() {
      await loadYouTubeIframeApi();
      if (cancelled || !playerHostRef.current) return;
      playerRef.current = new window.YT!.Player(playerHostRef.current, {
        playerVars: {
          autoplay: 1,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
        },
        events: {
          onStateChange: (event) => {
            if (event.data === window.YT!.PlayerState.ENDED) {
              endedHandlerRef.current();
            }
          },
        },
      });
    }
    startPlayer();
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, []);

  const handleConnect = useCallback(() => {
    const channel = channelInput.trim().toLowerCase().replace(/^#/, '');
    if (!channel) return;
    if (channel === activeChannel && status === 'connected') return;

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    setStatus('connecting');
    setStatusMessage(null);

    const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    wsRef.current = ws;

    ws.onopen = () => {
      const anonId = Math.floor(10000 + Math.random() * 89999);
      ws.send('CAP REQ :twitch.tv/tags');
      ws.send('PASS SCHMOOPIIE');
      ws.send(`NICK justinfan${anonId}`);
      ws.send(`JOIN #${channel}`);
      setActiveChannel(channel);
      setStatus('connected');
      setStatusMessage(null);
    };

    ws.onmessage = (event) => {
      const lines = String(event.data).split('\r\n');
      for (const line of lines) {
        if (!line) continue;

        if (line.startsWith('PING')) {
          ws.send(line.replace('PING', 'PONG'));
          continue;
        }

        const privmsgMatch = line.match(/PRIVMSG #\S+ :(.*)$/);
        if (!privmsgMatch) continue;

        const message = privmsgMatch[1].trim();
        const displayNameMatch = line.match(/display-name=([^;]+)/);
        const userMatch = line.match(/:([^!]+)!/);
        const username =
          (displayNameMatch && displayNameMatch[1]) ||
          (userMatch && userMatch[1]) ||
          'unknown';

        if (message.toLowerCase() === '!vs') {
          if (!nowPlayingRef.current || skipVotersRef.current.has(username)) return;
          skipVotersRef.current.add(username);
          const nextVoteCount = skipVotersRef.current.size;
          setSkipVotes(nextVoteCount);
          if (nextVoteCount >= SKIP_VOTE_THRESHOLD) {
            skipVoteHandlerRef.current();
          }
          continue;
        }

        const videoId = parseRequest(message);
        if (!videoId) continue;
        if (seenIdsRef.current.has(videoId)) continue;

        const requester = username;
        const item: QueueItem = {
          id: `${videoId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          videoId,
          title: 'Loading title…',
          requester,
        };

        seenIdsRef.current.add(videoId);
        setQueueBoth([...queueRef.current, item]);

        if (!nowPlayingRef.current) {
          setQueueBoth(queueRef.current.filter((entry) => entry.id !== item.id));
          setPlaying(item);
        }

        fetchVideoTitle(videoId).then((title) => {
          setQueueBoth(
            queueRef.current.map((entry) =>
              entry.id === item.id ? { ...entry, title } : entry
            )
          );
          if (nowPlayingRef.current?.id === item.id) {
            setPlaying({ ...item, title });
          }
        });
      }
    };

    ws.onerror = () => {
      setStatus('error');
      setStatusMessage(`Could not connect to #${channel}. Check your connection.`);
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        setStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      }
    };
  }, [activeChannel, channelInput, setPlaying, setQueueBoth, status]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const handleSkip = useCallback(() => {
    if (queueRef.current.length === 0) {
      playerRef.current?.stopVideo();
      setPlaying(null);
      return;
    }
    playNext();
  }, [playNext, setPlaying]);

  const handleClearQueue = useCallback(() => {
    for (const entry of queueRef.current) {
      seenIdsRef.current.delete(entry.videoId);
    }
    setQueueBoth([]);
  }, [setQueueBoth]);

  useEffect(() => {
    endedHandlerRef.current = () => {
      if (queueRef.current.length > 0) {
        playNext();
      } else {
        setPlaying(null);
      }
    };
  }, [playNext, setPlaying]);

  useEffect(() => {
    if (!nowPlaying || !playerRef.current) return;
    playerRef.current.loadVideoById(nowPlaying.videoId);
  }, [nowPlaying]);

  useEffect(() => {
    skipVoteHandlerRef.current = handleSkip;
  }, [handleSkip]);

  const statusDot =
    status === 'connected'
      ? 'bg-emerald-400'
      : status === 'connecting'
        ? 'bg-amber-400 animate-pulse'
        : status === 'error'
          ? 'bg-rose-400'
          : 'bg-zinc-500';

  const statusLabel =
    status === 'connected'
      ? `Connected to #${activeChannel}`
      : status === 'connecting'
        ? 'Connecting…'
        : status === 'error'
          ? (statusMessage ?? 'Connection failed')
          : 'Not connected';

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 font-sans">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(145,70,255,0.08),transparent_60%)]" />

      <div className="relative mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 border-b border-zinc-800/80 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 ring-1 ring-violet-500/30">
              <Radio className="h-5 w-5 text-violet-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Offline Chat Watch Party</h1>
              <p className="text-sm text-zinc-400">
                Chat sends{' '}
                <code className="rounded bg-zinc-800 px-1 py-0.5 text-xs text-zinc-300">
                  !r &lt;youtube link&gt;
                </code>{' '}
                to queue videos
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative">
              <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2">
                <Link2 className="h-4 w-4 text-zinc-500" />
              </div>
              <input
                type="text"
                value={channelInput}
                onChange={(event) => setChannelInput(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') handleConnect();
                }}
                placeholder="Channel name"
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 py-2 pl-9 pr-3 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/30 sm:w-48"
              />
            </div>

            <button
              onClick={handleConnect}
              disabled={status === 'connecting'}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {status === 'connecting' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
