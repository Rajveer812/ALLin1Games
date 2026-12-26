import React, { useState, useEffect, lazy, Suspense } from 'react';
import {
  Copy,
  Link2,
  LogOut,
  Crown,
  Play,
  RotateCcw,
  ShieldCheck,
  UserX,
  UserPlus,
  Users,
  Bot,
  Eye,
  Clock,
  Sliders,
  MessageSquare,
  Gamepad2,
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import {
  FloatingReaction,
  FriendItem,
  GameMeta,
  GameType,
  RoomState,
  User,
} from '../types';
import { RoomChatPanel } from './RoomChatPanel';
import { VoiceChatBar } from './VoiceChatBar';
import { VictoryConfetti } from './VictoryConfetti';

const FairnessModal = lazy(() =>
  import('./FairnessModal').then((m) => ({ default: m.FairnessModal }))
);
const LudoBoard = lazy(() =>
  import('../games/LudoBoard').then((m) => ({ default: m.LudoBoard }))
);
const ScribblBoard = lazy(() =>
  import('../games/ScribblBoard').then((m) => ({ default: m.ScribblBoard }))
);
const UnoBoard = lazy(() =>
  import('../games/UnoBoard').then((m) => ({ default: m.UnoBoard }))
);
const BingoBoard = lazy(() =>
  import('../games/BingoBoard').then((m) => ({ default: m.BingoBoard }))
);
const PenFightBoard = lazy(() =>
  import('../games/PenFightBoard').then((m) => ({ default: m.PenFightBoard }))
);
const DeskSlideBoard = lazy(() =>
  import('../games/DeskSlideBoard').then((m) => ({ default: m.DeskSlideBoard }))
);
const WordHuntBoard = lazy(() =>
  import('../games/WordHuntBoard').then((m) => ({ default: m.WordHuntBoard }))
);

const GAME_IMAGES: Record<GameType, string> = {
  ludo: '/games/ludo.webp',
  scribbl: '/games/scribbl.webp',
  uno: '/games/uno.webp',
  bingo: '/games/bingo.webp',
  penfight: '/games/penfight.webp',
  deskslide: '/games/deskslide.webp',
  wordhunt: '/games/wordhunt.webp',
};

const CUSTOM_PACK_PRESETS = [
  { label: 'Tech & Coding', words: 'algorithm, firewall, database, typescript, docker, kubernetes, neural network, keyboard, cloud, debugging' },
  { label: 'Movies & Pop', words: 'inception, spiderman, lightsaber, hogwarts, popcorn, director, oscar, soundtrack, superhero, dinosaur' },
  { label: 'Desi & Foodie', words: 'biryani, samosa, masala chai, pani puri, gulab jamun, dosa, paneer, mango lassi, tandoori, jalebi' },
];

interface RoomArenaProps {
  room: RoomState;
  currentUser: User;
  games: GameMeta[];
  friends: FriendItem[];
  socket: Socket | null;
  reactions: FloatingReaction[];
  onLeaveRoom: () => void;
  onStartGame: () => void;
  onReturnToLobby: () => void;
  onChangeGame: (gameType: GameType, options?: Record<string, unknown>) => void;
  onUpdateOptions: (options: Record<string, unknown>) => void;
  onAddBot: () => void;
  onKickMember: (targetUserId: number) => void;
  onSpectateToPlayer: () => void;
  onInviteFriend: (friendId: number, friendName: string) => void;
  onGameAction: (action: string, payload?: Record<string, unknown>) => void;
  onSendChat: (text: string) => void;
  onSendReaction: (emoji: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const RoomArena: React.FC<RoomArenaProps> = ({
  room,
  currentUser,
  games,
  friends,
  socket,
  reactions,
  onLeaveRoom,
  onStartGame,
  onReturnToLobby,
  onChangeGame,
  onUpdateOptions,
  onAddBot,
  onKickMember,
  onSpectateToPlayer,
  onInviteFriend,
  onGameAction,
  onSendChat,
  onSendReaction,
  onToast,
}) => {
  const [fairnessOpen, setFairnessOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'game' | 'chat'>('game');
  const [unreadMobileChat, setUnreadMobileChat] = useState(0);
  const [customWordsDraft, setCustomWordsDraft] = useState(
    String(room.options?.customWords || '')
  );
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    setCustomWordsDraft(String(room.options?.customWords || ''));
  }, [room.options?.customWords]);

  // Update reconnect countdown clock smoothly
  useEffect(() => {
    const hasDisconnected = room.members.some((m) => !m.online && m.reconnectDeadline);
    if (!hasDisconnected) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [room.members]);

  // Track unread chat messages when on mobile Game tab
  useEffect(() => {
    if (mobileTab === 'chat') {
      setUnreadMobileChat(0);
    }
  }, [mobileTab]);

  useEffect(() => {
    if (mobileTab === 'game' && room.chat.length > 0) {
      setUnreadMobileChat((c) => Math.min(99, c + 1));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.chat.length]);

  const isHost = room.hostId === currentUser.id;
  const isSpectator = Boolean(room.spectators?.some((s) => s.userId === currentUser.id));
  const activeMeta = games.find((g) => g.id === room.gameType);
  const supportsBots =
    room.gameType === 'ludo' ||
    room.gameType === 'uno' ||
    room.gameType === 'penfight' ||
    room.gameType === 'deskslide';
  const onlineFriends = friends.filter(
    (f) =>
      f.status === 'accepted' &&
      f.online &&
      !room.members.some((m) => m.userId === f.user.id) &&
      !room.spectators?.some((s) => s.userId === f.user.id)
  );

  const turnTimeSec = Number(room.options?.turnTimeSec) || 0;
  const reconnectGraceSec = Number(room.options?.reconnectGraceSec) || 60;
  const scribblRounds = Number(room.options?.rounds) || 3;
  const scribblDrawTime = Number(room.options?.drawTimeSec) || 75;
  const scribblDifficulty = String(room.options?.difficulty || 'medium');

  const copyCode = async () => {
    await navigator.clipboard.writeText(room.code);
    onToast(`Team code ${room.code} copied!`, 'success');
  };

  const copyInviteLink = async () => {
    const url = `${window.location.origin}/?join=${room.code}`;
    await navigator.clipboard.writeText(url);
    onToast('Invite link copied! Share it with friends.', 'success');
  };

  const renderGameStage = () => {
    if (!room.game) {
      return (
        <div className="rounded-3xl bg-slate-900/75 border border-white/10 p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={GAME_IMAGES[room.gameType]}
                alt={`${activeMeta?.name || room.gameType} cover`}
                className="w-16 h-11 sm:w-20 sm:h-12 rounded-xl object-cover border border-white/15 shrink-0 shadow"
              />
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                  Waiting in Squad Lobby
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white truncate">{room.name}</h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {isSpectator && activeMeta && room.members.length < activeMeta.maxPlayers && (
                <button
                  type="button"
                  onClick={onSpectateToPlayer}
                  className="px-4 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs sm:text-sm cursor-pointer"
                >
                  Take Player Seat
                </button>
              )}
              {isHost && (
                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={
                    !activeMeta ||
                    room.members.length < activeMeta.minPlayers ||
                    room.members.length > activeMeta.maxPlayers
                  }
                  className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-black text-sm flex items-center gap-2 shadow-lg cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Start {activeMeta?.name}
                </button>
              )}
            </div>
          </div>

          {/* Switch Game (Host) */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {isHost ? 'Select Game for This Squad' : 'Selected Game'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {games.map((g) => {
                const selected = g.id === room.gameType;
                return (
                  <button
                    key={g.id}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onChangeGame(g.id)}
                    className={`p-2 rounded-2xl border text-left transition flex items-center gap-2.5 ${
                      selected
                        ? 'bg-indigo-600/25 border-indigo-400 text-white shadow'
                        : 'bg-slate-950/60 border-white/10 text-slate-300'
                    } ${isHost ? 'hover:bg-slate-800 cursor-pointer' : 'cursor-default'}`}
                  >
                    <img
                      src={GAME_IMAGES[g.id]}
                      alt=""
                      className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10"
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold truncate">{g.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {g.minPlayers}–{g.maxPlayers} players
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Players & AI Bots */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Squad Members ({room.members.length}/{activeMeta?.maxPlayers})
              </span>
              <div className="flex items-center gap-2">
                {isHost && supportsBots && activeMeta && room.members.length < activeMeta.maxPlayers && (
                  <button
                    type="button"
                    onClick={onAddBot}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/40 text-cyan-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bot className="w-3.5 h-3.5" />
                    Add AI Bot
                  </button>
                )}
                {activeMeta && room.members.length < activeMeta.minPlayers && (
                  <span className="text-xs text-amber-300 font-semibold">
                    Need {activeMeta.minPlayers}+ players
                  </span>
                )}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-2.5">
              {room.members.map((m) => (
                <div
                  key={m.userId}
                  className="p-3 rounded-2xl bg-slate-950/70 border border-white/10 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0"
                      style={{ backgroundColor: m.avatarColor }}
                    >
                      {m.avatarEmoji}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white flex items-center gap-1.5 truncate">
                        {m.displayName}
                        {m.userId === room.hostId && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                        {m.isBot && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                            AI
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400">
                        {m.isBot
                          ? 'Automated Bot'
                          : m.online
                            ? `@${m.username} • Ready`
                            : `Reconnecting (${Math.max(
                                0,
                                Math.ceil(((m.reconnectDeadline || nowMs) - nowMs) / 1000)
                              )}s)`}
                      </div>
                    </div>
                  </div>
                  {isHost && m.userId !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => onKickMember(m.userId)}
                      className="p-2 rounded-xl hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                      title={m.isBot ? 'Remove bot' : 'Kick player'}
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Match Rules & Timers (Host Editable) */}
          <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" />
              Match Settings & Timers {isHost ? '' : '(Host Controlled)'}
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              {(room.gameType === 'ludo' ||
                room.gameType === 'uno' ||
                room.gameType === 'penfight' ||
                room.gameType === 'deskslide') && (
                <div className="space-y-1">
                  <label className="text-slate-400 font-semibold flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Turn Clock
                  </label>
                  <div className="flex gap-1.5">
                    {[0, 15, 30, 45].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateOptions({ turnTimeSec: sec })}
                        className={`flex-1 py-1.5 rounded-lg font-bold transition ${
                          turnTimeSec === sec
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-900 text-slate-400'
                        } ${isHost ? 'cursor-pointer hover:bg-slate-800' : 'cursor-default'}`}
                      >
                        {sec === 0 ? 'Off' : `${sec}s`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-slate-400 font-semibold">Reconnection Grace Timer</label>
                <div className="flex gap-1.5">
                  {[30, 60, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateOptions({ reconnectGraceSec: sec })}
                      className={`flex-1 py-1.5 rounded-lg font-bold transition ${
                        reconnectGraceSec === sec
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-900 text-slate-400'
                      } ${isHost ? 'cursor-pointer hover:bg-slate-800' : 'cursor-default'}`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Scribbl Custom Words, Difficulty & Rounds */}
            {room.gameType === 'scribbl' && (
              <div className="space-y-3 pt-2 border-t border-white/10 text-xs">
                <div className="space-y-1">
                  <label className="text-slate-400 font-semibold">Word Difficulty Level</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([
                      { id: 'easy', label: 'Easy' },
                      { id: 'medium', label: 'Medium' },
                      { id: 'hard', label: 'Hard' },
                      { id: 'mixed', label: 'Mixed' },
                    ] as const).map((lvl) => (
                      <button
                        key={lvl.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateOptions({ difficulty: lvl.id })}
                        className={`py-1.5 rounded-lg font-bold transition ${
                          scribblDifficulty === lvl.id
                            ? lvl.id === 'hard'
                              ? 'bg-rose-600 text-white'
                              : lvl.id === 'easy'
                                ? 'bg-emerald-600 text-white'
                                : 'bg-cyan-600 text-white'
                            : 'bg-slate-900 text-slate-400'
                        } ${isHost ? 'cursor-pointer hover:bg-slate-800' : 'cursor-default'}`}
                      >
                        {lvl.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-slate-400 font-semibold">Rounds</label>
                    <div className="flex gap-1.5">
                      {[2, 3, 4, 5].map((r) => (
                        <button
                          key={r}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateOptions({ rounds: r })}
                          className={`flex-1 py-1.5 rounded-lg font-bold ${
                            scribblRounds === r
                              ? 'bg-cyan-600 text-white'
                              : 'bg-slate-900 text-slate-400'
                          } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="text-slate-400 font-semibold">Draw Time</label>
                    <div className="flex gap-1.5">
                      {[45, 75, 100].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          disabled={!isHost}
                          onClick={() => onUpdateOptions({ drawTimeSec: sec })}
                          className={`flex-1 py-1.5 rounded-lg font-bold ${
                            scribblDrawTime === sec
                              ? 'bg-cyan-600 text-white'
                              : 'bg-slate-900 text-slate-400'
                          } ${isHost ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                          {sec}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-slate-400 font-semibold">
                      Custom Word Pack (comma-separated, optional)
                    </label>
                    {isHost && (
                      <div className="flex flex-wrap gap-1">
                        {CUSTOM_PACK_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => {
                              setCustomWordsDraft(p.words);
                              onUpdateOptions({ customWords: p.words });
                            }}
                            className="px-2 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-semibold cursor-pointer"
                          >
                            + {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      disabled={!isHost}
                      value={customWordsDraft}
                      onChange={(e) => setCustomWordsDraft(e.target.value)}
                      placeholder="e.g. pizza, rocket, biryani, dragon..."
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs outline-none focus:border-cyan-400 disabled:opacity-60"
                    />
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateOptions({ customWords: customWordsDraft });
                          onToast('Word pack saved!', 'success');
                        }}
                        className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold cursor-pointer"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Invite Online Friends */}
          <div className="rounded-2xl bg-slate-950/50 border border-white/10 p-4 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              Invite Online Friends
            </div>
            {onlineFriends.length === 0 ? (
              <div className="text-xs text-slate-400">
                Share Team Code <span className="font-mono text-white font-bold">{room.code}</span> or the Invite Link above!
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {onlineFriends.map((f) => (
                  <button
                    key={f.user.id}
                    type="button"
                    onClick={() => onInviteFriend(f.user.id, f.user.displayName)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{f.user.avatarEmoji}</span>
                    <span>{f.user.displayName}</span>
                    <UserPlus className="w-3.5 h-3.5" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (room.game.gameType === 'ludo') {
      return <LudoBoard state={room.game} currentUserId={currentUser.id} onAction={onGameAction} />;
    }
    if (room.game.gameType === 'scribbl') {
      return (
        <ScribblBoard
          state={room.game}
          currentUserId={currentUser.id}
          socket={socket}
          onAction={onGameAction}
        />
      );
    }
    if (room.game.gameType === 'uno') {
      return <UnoBoard state={room.game} currentUserId={currentUser.id} onAction={onGameAction} />;
    }
    if (room.game.gameType === 'penfight') {
      return <PenFightBoard state={room.game} currentUserId={currentUser.id} onAction={onGameAction} />;
    }
    if (room.game.gameType === 'deskslide') {
      return <DeskSlideBoard state={room.game} currentUserId={currentUser.id} onAction={onGameAction} />;
    }
    if (room.game.gameType === 'wordhunt') {
      return <WordHuntBoard state={room.game} currentUserId={currentUser.id} onAction={onGameAction} />;
    }
    return (
      <BingoBoard
        state={room.game}
        currentUserId={currentUser.id}
        isHost={isHost}
        onAction={onGameAction}
      />
    );
  };

  const isScribblDrawing =
    room.game?.gameType === 'scribbl' && room.game.phase === 'drawing';
  const isScribblDrawer =
    room.game?.gameType === 'scribbl' &&
    room.game.phase === 'drawing' &&
    room.game.drawerUserId === currentUser.id;

  const disconnectedPlayers = room.members.filter((m) => !m.online && m.reconnectDeadline);

  return (
    <div className="max-w-[1400px] mx-auto px-3.5 py-3 sm:p-4 lg:px-5 lg:py-3 space-y-3 animate-fade-up">
      {/* Room Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-white/10 rounded-2xl p-2.5 sm:px-4 sm:py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="px-2.5 py-1.5 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center gap-1.5">
            <span className="text-[10px] uppercase text-indigo-300 font-semibold hidden sm:inline">
              Code
            </span>
            <span className="font-mono font-extrabold text-xs sm:text-sm tracking-widest text-white">
              {room.code}
            </span>
            <button
              type="button"
              onClick={copyCode}
              className="p-1 rounded hover:bg-white/10 text-indigo-200 cursor-pointer"
              title="Copy Team Code"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={copyInviteLink}
            className="px-2.5 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/30 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Invite Link</span>
          </button>

          {room.game && (
            <button
              type="button"
              onClick={() => setFairnessOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fairness</span>
            </button>
          )}

          <VoiceChatBar
            socket={socket}
            currentUserId={currentUser.id}
            voicePeers={room.voicePeers || []}
            members={[...room.members, ...(room.spectators || [])]}
            onToast={onToast}
          />
        </div>

        <div className="flex items-center gap-2">
          {room.game && isHost && (
            <>
              {room.game.phase === 'finished' && (
                <button
                  type="button"
                  onClick={onStartGame}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Play Again
                </button>
              )}
              <button
                type="button"
                onClick={onReturnToLobby}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Lobby
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Leave
          </button>
        </div>
      </div>

      {/* Spectator & Reconnecting Alerts */}
      {(isSpectator || (room.spectators && room.spectators.length > 0) || disconnectedPlayers.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          {isSpectator && (
            <div className="px-3 py-1.5 rounded-xl bg-violet-500/20 border border-violet-400/40 text-violet-200 text-xs font-semibold flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              Spectator Mode — Watching live match
            </div>
          )}
          {room.spectators && room.spectators.length > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-slate-900/80 border border-white/10 text-slate-300 text-xs flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-slate-400" />
              {room.spectators.length} spectator{room.spectators.length > 1 ? 's' : ''}
            </div>
          )}
          {disconnectedPlayers.map((dp) => (
            <div
              key={dp.userId}
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-semibold"
            >
              ⏳ {dp.displayName} reconnecting (
              {Math.max(0, Math.ceil(((dp.reconnectDeadline || nowMs) - nowMs) / 1000))}s left)
            </div>
          ))}
        </div>
      )}

      {/* Mobile Tab Switcher (Game vs Chat) */}
      <div className="lg:hidden grid grid-cols-2 bg-slate-900/90 p-1 rounded-2xl border border-white/10">
        <button
          type="button"
          onClick={() => setMobileTab('game')}
          className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileTab === 'game' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
          }`}
        >
          <Gamepad2 className="w-4 h-4" />
          Game Stage
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('chat')}
          className={`py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer relative ${
            mobileTab === 'chat' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          Squad Chat
          {unreadMobileChat > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
              {unreadMobileChat}
            </span>
          )}
        </button>
      </div>

      {/* Arena Main Layout */}
      <div className="grid lg:grid-cols-[1fr_290px] xl:grid-cols-[1fr_320px] gap-3 items-start">
        <div className={`relative min-w-0 ${mobileTab === 'chat' ? 'hidden lg:block' : 'block'}`}>
          <Suspense
            fallback={
              <div className="min-h-[340px] flex items-center justify-center text-slate-400 text-sm">
                Loading game board...
              </div>
            }
          >
            {renderGameStage()}
          </Suspense>

          {/* Floating Emoji Reactions Overlay */}
          <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 overflow-hidden h-52">
            {reactions.map((r) => (
              <div
                key={r.id}
                className="animate-float-reaction absolute bottom-0 flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/80 border border-white/15 shadow-xl"
                style={{ left: `${r.xPercent}%` }}
              >
                <span className="text-2xl">{r.emoji}</span>
                <span className="text-[11px] font-semibold text-white">{r.displayName}</span>
              </div>
            ))}
          </div>
        </div>

        <div
          className={`lg:h-[calc(100dvh-132px)] lg:max-h-[680px] h-[calc(100dvh-235px)] min-h-[340px] ${
            mobileTab === 'game' ? 'hidden lg:block' : 'block'
          }`}
        >
          <RoomChatPanel
            messages={room.chat}
            onSendMessage={onSendChat}
            onSendReaction={onSendReaction}
            isScribblGuessing={isScribblDrawing && !isSpectator}
            isScribblDrawer={isScribblDrawer}
          />
        </div>
      </div>

      <Suspense fallback={null}>
        <FairnessModal
          open={fairnessOpen}
          onClose={() => setFairnessOpen(false)}
          fairness={room.game ? room.game.fairness : null}
        />
      </Suspense>

      <VictoryConfetti active={room.game?.phase === 'finished'} />
    </div>
  );
};
