import { useCallback, useEffect, useRef, useState } from 'react';
import { multiplayerSocketUrl } from '../../api/multiplayer';
import { createClockSync } from './clockSync';
import { createScoresStore, type ScoresStore } from './scoresStore';
import type {
  ArtistRoundOption,
  MultiplayerGameMode,
  MultiplayerGuessMode,
  MultiplayerRoomSnapshot,
  MultiplayerScoreEntry,
} from '../../types/api';

export type MultiplayerConnectionStatus = 'connecting' | 'open' | 'closed';

export interface MultiplayerRound {
  roundIndex: number;
  totalRounds: number;
  startedAt: number;
  /** Cap on the whole round; it can end earlier when everyone has answered. */
  roundDurationMs: number;
  snippetSchedule: readonly number[];
  /** Null in a host-only event: the player's device is not told what is playing. */
  previewUrl: string;
  albumArtUrl: string | null;
  pictureUrl: string | null;
  revealDurationMs: number;
  guessMode?: MultiplayerGuessMode;
  gameMode?: MultiplayerGameMode;
  /** Present in choice mode: the same three answers for every player in the room. */
  options?: ArtistRoundOption[];
}

/**
 * Confirmation that a guess was accepted — deliberately *not* whether it was right.
 *
 * The server withholds the outcome until the reveal so nobody learns their result early. What
 * came back before was `correct` and `points`, which is why the round used to announce itself.
 */
export interface MultiplayerGuessResult {
  /** Your standing across the whole room. The scoreboard only carries the top ten. */
  yourRank?: number;
  totalPlayers?: number;
  stageIndex: number;
  /** The track this player committed to. Absent on a skip. */
  guessedTrackId?: string;
}

/** Your place across the whole room as of the last reveal; the scores frame stops at ten. */
export interface MultiplayerStanding {
  rank: number;
  score: number;
  totalPlayers: number;
}

export interface MultiplayerRoundEnd {
  /** When the reveal ends, from the server. Absent only if an old client meets a new server. */
  revealEndsAt?: number;
  correct: {
    title: string;
    artist: string;
    albumArtUrl: string | null;
    /** Present so the reveal can play the song, not just name it. */
    previewUrl?: string | null;
  } | null;
  scores: MultiplayerScoreEntry[];
  /** How many picked each option, by track id. Events only. */
  answers?: Record<string, number>;
}

/** One song the room played, for the set list on the results screen. */
export interface MultiplayerPlayedSong {
  title: string;
  artist: string;
  albumArtUrl: string | null;
  previewUrl: string | null;
}

export interface MultiplayerGameOver {
  scores: MultiplayerScoreEntry[];
  winner: { playerId: string; displayName: string; score: number } | null;
  /** Everything played, so the results screen can be listened back to. */
  songs: MultiplayerPlayedSong[];
}

/** What the host's console needs about the running round. Only ever sent to the host. */
export interface HostRound {
  roundIndex: number;
  totalRounds: number;
  /** On this device's clock. */
  playAt: number;
  roundEndsAt: number;
  playbackSeconds: number;
  previewUrl: string | null;
  title: string | null;
  artist: string | null;
  albumArtUrl: string | null;
  /** The round's options, in their plain order, so the console can show the answer split. */
  options?: ArtistRoundOption[];
}

export interface HostPlayer {
  playerId: string;
  displayName: string;
  avatar: string | null;
  score: number;
  connected: boolean;
}

interface ServerMessage {
  selfId: string;
  type: string;
  [key: string]: unknown;
}

interface UseMultiplayerGameResult {
  connectionStatus: MultiplayerConnectionStatus;
  room: MultiplayerRoomSnapshot | null;
  selfId: string | null;
  round: MultiplayerRound | null;
  stageIndex: number;
  roundEnd: MultiplayerRoundEnd | null;
  gameOver: MultiplayerGameOver | null;
  /** Changes many times a second in a big room, so it is subscribed to, not passed as state. */
  scoresStore: ScoresStore;
  hostRound: HostRound | null;
  /** The host's player search results. */
  hostPlayers: HostPlayer[] | null;
  paused: boolean;
  audioStopped: boolean;
  skippedSong: string | null;
  /** Why the server ended this connection for good. */
  closedReason: string | null;
  errorCode: string | null;
  lastGuess: MultiplayerGuessResult | null;
  standing: MultiplayerStanding | null;
  error: string | null;
  /** "<name> wants their seat back" requests, sent to whoever holds the host role. */
  rejoinRequests: { id: string; name: string }[];
  /** This device asked for a dropped seat by name and waits for the host. */
  rejoinPending: boolean;
  startGame: () => void;
  reveal: () => void;
  submitGuess: (trackId: string) => void;
  nextRound: () => void;
  /** Host-only: repoints the room at a different artist or category and returns it to the lobby. */
  changeSource: (source: { artistId: number } | { categoryId: string }) => void;
  leave: () => void;
  /** Sends a host control. The server checks it came from the host. */
  hostCommand: (type: string, extra?: Record<string, unknown>) => void;
}

/** Close codes meaning "do not come back": replaced by another tab, removed, event over. */
const FINAL_CLOSE_CODES = new Set([4001, 4002, 4003]);
const RECONNECT_BASE_MS = 800;
const RECONNECT_MAX_MS = 15_000;
const CLOCK_SAMPLES = 5;
/** {code, token} of the last seat taken. localStorage, so a closed browser can still take it back. */
const SEAT_STORE = 'chorus-seat';

export function savedSeatToken(code: string): string | null {
  try {
    const seat = JSON.parse(localStorage.getItem(SEAT_STORE) ?? 'null') as {
      code?: string;
      token?: string;
    } | null;
    return seat?.code === code && seat.token ? seat.token : null;
  } catch {
    return null;
  }
}

function snapshotScores(room: MultiplayerRoomSnapshot): MultiplayerScoreEntry[] {
  return room.players.map((p) => ({
    playerId: p.playerId,
    displayName: p.displayName,
    score: p.score,
    // Lobby/snapshot rows have no answer times yet; the server fills these in once a round runs.
    totalAnswerMs: 0,
    answered: p.roundAnswered,
    correctThisRound: p.roundCorrect,
    stageIndex: p.stageIndex,
  }));
}

/** Connects to the real-time multiplayer socket for a room and keeps client state in sync
 *  with the server-driven game timeline (rounds, per-player reveals, scores). Pass a nickname
 *  to join with a chosen name; pass `null` to hold off connecting until the player joins. */
export function useMultiplayerGame(
  code: string,
  nickname?: string | null,
  options: { password?: string; hostEventId?: string; watchKey?: string; avatar?: string } = {},
): UseMultiplayerGameResult {
  const [connectionStatus, setConnectionStatus] =
    useState<MultiplayerConnectionStatus>('connecting');
  const [room, setRoom] = useState<MultiplayerRoomSnapshot | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [round, setRound] = useState<MultiplayerRound | null>(null);
  const [stageIndex, setStageIndex] = useState(0);
  const [roundEnd, setRoundEnd] = useState<MultiplayerRoundEnd | null>(null);
  const [gameOver, setGameOver] = useState<MultiplayerGameOver | null>(null);
  const [scoresStore] = useState(createScoresStore);
  const [hostRound, setHostRound] = useState<HostRound | null>(null);
  const [paused, setPaused] = useState(false);
  const [audioStopped, setAudioStopped] = useState(false);
  const [skippedSong, setSkippedSong] = useState<string | null>(null);
  const [closedReason, setClosedReason] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [clock] = useState(createClockSync);
  const [hostPlayers, setHostPlayers] = useState<HostPlayer[] | null>(null);
  const [lastGuess, setLastGuess] = useState<MultiplayerGuessResult | null>(null);
  const [standing, setStanding] = useState<MultiplayerStanding | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejoinRequests, setRejoinRequests] = useState<{ id: string; name: string }[]>([]);
  const [rejoinPending, setRejoinPending] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const codeRef = useRef(code);
  codeRef.current = code;
  const nicknameRef = useRef(nickname);
  nicknameRef.current = nickname;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const attemptsRef = useRef(0);
  const finalCloseRef = useRef(false);

  const handleServerMessage = useCallback(
    (raw: ServerMessage) => {
      if (raw.selfId) setSelfId(raw.selfId);

      switch (raw.type) {
        case 'room_state': {
          const snapshot = raw.room as MultiplayerRoomSnapshot;
          setRoom(snapshot);
          setRejoinPending(false);
          setErrorCode(null);
          setPaused(snapshot.paused ?? false);
          // Membership changes (and reconnects) arrive mid-game, and must not wipe the running round.
          if (snapshot.phase === 'lobby' || (!snapshot.event && snapshot.phase === 'starting')) {
            scoresStore.set({ rows: snapshotScores(snapshot) });
            setGameOver(null);
            setRoundEnd(null);
          }
          // A room back in the lobby has no round by definition. Without this the last round of
          // the previous game survives, and the host switching to a new artist drops everyone
          // back into the finished game's screen instead of the lobby — `round` is checked
          // before `room.phase` when deciding what to render.
          if (snapshot.phase === 'lobby') {
            setRound(null);
            setStageIndex(0);
            setLastGuess(null);
            setStanding(null);
          }
          break;
        }
        case 'round_start': {
          setAudioStopped(false);
          setPaused(false);
          setRound({
            roundIndex: raw.roundIndex as number,
            totalRounds: raw.totalRounds as number,
            startedAt: clock.toLocal(raw.startedAt as number),
            roundDurationMs: raw.roundDurationMs as number,
            snippetSchedule: raw.snippetSchedule as readonly number[],
            previewUrl: raw.previewUrl as string,
            albumArtUrl: raw.albumArtUrl as string | null,
            pictureUrl: raw.pictureUrl as string | null,
            revealDurationMs: raw.revealDurationMs as number,
            guessMode: raw.guessMode as MultiplayerGuessMode | undefined,
            gameMode: raw.gameMode as MultiplayerGameMode | undefined,
            options: raw.options as ArtistRoundOption[] | undefined,
          });
          setStageIndex(0);
          setRoundEnd(null);
          setLastGuess(null);
          setGameOver(null);
          /*
           * Clear the per-round flags rather than waiting for the `scores` frame that follows.
           * `answered` gates the guess UI, so carrying the previous round's value even for the
           * moment between the two messages shows a locked board at the start of every round —
           * and if the scores frame is ever dropped or reordered, it never unlocks at all.
           * Totals are left alone; only the server changes those.
           */
          scoresStore.set({
            rows: scoresStore
              .get()
              .rows.map((s) => ({ ...s, answered: false, correctThisRound: null, stageIndex: 0 })),
          });
          break;
        }
        case 'seat':
          try {
            localStorage.setItem(
              SEAT_STORE,
              JSON.stringify({ code: codeRef.current, token: raw.token }),
            );
          } catch {
            /* localStorage unavailable */
          }
          break;
        case 'stage':
          setStageIndex(raw.stageIndex as number);
          break;
        case 'guess_result':
          setLastGuess({
            stageIndex: raw.stageIndex as number,
            guessedTrackId: raw.guessedTrackId as string | undefined,
            yourRank: raw.yourRank as number | undefined,
            totalPlayers: raw.totalPlayers as number | undefined,
          });
          break;
        case 'standing':
          setStanding({
            rank: raw.rank as number,
            score: raw.score as number,
            totalPlayers: raw.totalPlayers as number,
          });
          break;
        case 'scores':
          scoresStore.set({
            rows: raw.scores as MultiplayerScoreEntry[],
            answeredCount: (raw.answeredCount as number | undefined) ?? null,
            totalPlayers: (raw.totalPlayers as number | undefined) ?? null,
          });
          break;
        case 'pong': {
          if (typeof raw.t === 'number' && typeof raw.serverNow === 'number') {
            clock.addSample(raw.t, Date.now(), raw.serverNow);
          }
          break;
        }
        case 'host_round':
          setAudioStopped(false);
          setPaused(false);
          setHostRound({
            roundIndex: raw.roundIndex as number,
            totalRounds: raw.totalRounds as number,
            playAt: clock.toLocal(raw.playAt as number),
            roundEndsAt: clock.toLocal(raw.roundEndsAt as number),
            playbackSeconds: raw.playbackSeconds as number,
            previewUrl: raw.previewUrl as string | null,
            title: raw.title as string | null,
            artist: raw.artist as string | null,
            albumArtUrl: raw.albumArtUrl as string | null,
            options: raw.options as ArtistRoundOption[] | undefined,
          });
          break;
        case 'paused':
          setPaused(true);
          break;
        case 'resumed': {
          setPaused(false);
          const startedAt = clock.toLocal(raw.startedAt as number);
          const phaseEndsAt = clock.toLocal(raw.phaseEndsAt as number);
          setRound((r) => (r ? { ...r, startedAt } : r));
          setRoundEnd((r) => (r ? { ...r, revealEndsAt: phaseEndsAt } : r));
          break;
        }
        case 'round_extended': {
          const endsAt = clock.toLocal(raw.roundEndsAt as number);
          setRound((r) => (r ? { ...r, roundDurationMs: endsAt - r.startedAt } : r));
          setHostRound((h) => (h ? { ...h, roundEndsAt: endsAt } : h));
          break;
        }
        case 'host_players':
          setHostPlayers(raw.players as HostPlayer[]);
          break;
        case 'rejoin_requests':
          setRejoinRequests(raw.requests as { id: string; name: string }[]);
          break;
        case 'rejoin_pending':
          setRejoinPending(true);
          break;
        case 'stop_audio':
          setAudioStopped(true);
          break;
        case 'song_skipped':
          setSkippedSong(raw.title as string);
          break;
        case 'reveal_audio':
          setRoundEnd((r) =>
            r?.correct
              ? { ...r, correct: { ...r.correct, previewUrl: raw.previewUrl as string } }
              : r,
          );
          break;
        case 'room_closed':
        case 'kicked':
          finalCloseRef.current = true;
          setClosedReason((raw.reason ?? raw.message) as string);
          break;
        case 'round_end':
          setRoundEnd({
            correct: raw.correct as MultiplayerRoundEnd['correct'],
            scores: raw.scores as MultiplayerScoreEntry[],
            answers: raw.answers as Record<string, number> | undefined,
            revealEndsAt:
              raw.revealEndsAt != null ? clock.toLocal(raw.revealEndsAt as number) : undefined,
          });
          scoresStore.set({ rows: raw.scores as MultiplayerScoreEntry[] });
          break;
        case 'game_over':
          setGameOver({
            scores: raw.scores as MultiplayerScoreEntry[],
            winner: raw.winner as MultiplayerGameOver['winner'],
            songs: (raw.songs as MultiplayerPlayedSong[] | undefined) ?? [],
          });
          scoresStore.set({ rows: raw.scores as MultiplayerScoreEntry[] });
          /*
           * The finished round has to go with it.
           *
           * The room page renders the results screen when `gameOver` is set and the game screen
           * when `round` is set, in that order. Leaving the last round behind meant the moment
           * results stopped being shown — starting another game, a re-render — the page fell
           * through to the stale round, remounted the game, and the reveal effect autoplayed the
           * song that had just been missed. Nothing on the results screen reads either of these;
           * it has its own scores and set list.
           */
          setRound(null);
          setRoundEnd(null);
          break;
        case 'error':
          setRejoinPending(false);
          setError(raw.message as string);
          setErrorCode((raw.code as string | undefined) ?? null);
          break;
        default:
          break;
      }
    },
    [clock, scoresStore],
  );

  const connect = useCallback(() => {
    setConnectionStatus('connecting');
    wsRef.current?.close();

    const ws = new WebSocket(multiplayerSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setConnectionStatus('open');
      setError(null);
      setErrorCode(null);
      attemptsRef.current = 0;
      const { hostEventId, password, watchKey } = optionsRef.current;
      if (watchKey) {
        ws.send(JSON.stringify({ type: 'watch_room', code: codeRef.current, key: watchKey }));
      } else if (hostEventId) {
        ws.send(
          JSON.stringify({ type: 'host_event', eventId: hostEventId, code: codeRef.current }),
        );
      } else {
        const join: Record<string, unknown> = { type: 'join_room', code: codeRef.current };
        if (nicknameRef.current) join.nickname = nicknameRef.current;
        if (password) join.password = password;
        if (optionsRef.current.avatar) join.avatar = optionsRef.current.avatar;
        const seatToken = savedSeatToken(codeRef.current);
        if (seatToken) join.seatToken = seatToken;
        ws.send(JSON.stringify(join));
      }
      // A few samples spread out, so one slow moment does not decide this device's clock offset.
      for (let i = 0; i < CLOCK_SAMPLES; i += 1) {
        setTimeout(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
          }
        }, i * 300);
      }
    };
    ws.onmessage = (event) => {
      try {
        handleServerMessage(JSON.parse(event.data as string) as ServerMessage);
      } catch {
        /* ignore malformed frames */
      }
    };
    ws.onclose = (event) => {
      if (wsRef.current !== ws) return;
      if (FINAL_CLOSE_CODES.has(event.code)) {
        finalCloseRef.current = true;
        if (event.code === 4001) setClosedReason('This event is now open somewhere else.');
      }
      setConnectionStatus('closed');
    };
    ws.onerror = () => ws.close();
  }, [handleServerMessage]);

  useEffect(() => {
    if (nickname === null) return;
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect, nickname]);

  // The server keeps the seat through a dropped socket, so keep trying, with the saved seat token.
  // Backoff with full jitter, because when a venue's wifi blips every phone in the room comes back
  // at the same moment.
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (nickname === null) return;
    if (connectionStatus !== 'closed') return;
    if (finalCloseRef.current) return;
    const isEvent = !!room?.event || !!options.hostEventId || !!options.watchKey;
    if (isEvent && room?.phase === 'finished') return;
    if (['password_required', 'wrong_password', 'screen_refused'].includes(errorCode ?? '')) return;
    const attempt = attemptsRef.current;
    attemptsRef.current = attempt + 1;
    const ceiling = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt);
    const delay = RECONNECT_BASE_MS / 2 + Math.random() * ceiling;
    reconnectTimerRef.current = setTimeout(() => connect(), delay);
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    };
  }, [connectionStatus, room, connect, nickname, errorCode, options.hostEventId, options.watchKey]);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const startGame = useCallback(() => send({ type: 'start_game' }), [send]);
  const reveal = useCallback(() => send({ type: 'reveal' }), [send]);
  const submitGuess = useCallback((trackId: string) => send({ type: 'guess', trackId }), [send]);
  const nextRound = useCallback(() => send({ type: 'next_round' }), [send]);
  const changeSource = useCallback(
    (source: { artistId: number } | { categoryId: string }) =>
      send({ type: 'change_source', ...source }),
    [send],
  );
  const leave = useCallback(() => {
    finalCloseRef.current = true;
    send({ type: 'leave_room' });
    try {
      localStorage.removeItem(SEAT_STORE);
    } catch {
      /* localStorage unavailable */
    }
    wsRef.current?.close();
  }, [send]);
  const hostCommand = useCallback(
    (type: string, extra: Record<string, unknown> = {}) => send({ type, ...extra }),
    [send],
  );

  return {
    connectionStatus,
    room,
    selfId,
    round,
    stageIndex,
    roundEnd,
    gameOver,
    scoresStore,
    hostRound,
    hostPlayers,
    paused,
    audioStopped,
    skippedSong,
    closedReason,
    errorCode,
    lastGuess,
    standing,
    error,
    rejoinRequests,
    rejoinPending,
    startGame,
    reveal,
    submitGuess,
    nextRound,
    changeSource,
    leave,
    hostCommand,
  };
}
