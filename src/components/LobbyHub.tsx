import React, { useState } from 'react';
import {
  Dices,
  Brush,
  Layers,
  Grid3X3,
  Plus,
  Hash,
  Globe,
  Lock,
  Users,
  ShieldCheck,
  Sparkles,
  Crosshair,
  GitCommitHorizontal,
} from 'lucide-react';
import { GameMeta, GameType, PublicRoomSummary, User } from '../types';

const GAME_ICONS: Record<GameType, React.ReactNode> = {
  ludo: <Dices className="w-7 h-7 text-amber-300" />,
  scribbl: <Brush className="w-7 h-7 text-cyan-300" />,
  uno: <Layers className="w-7 h-7 text-rose-300" />,
  bingo: <Grid3X3 className="w-7 h-7 text-violet-300" />,
  penfight: <Crosshair className="w-7 h-7 text-emerald-300" />,
  deskslide: <GitCommitHorizontal className="w-7 h-7 text-pink-300" />,
};

const GAME_BG: Record<GameType, string> = {
  ludo: 'from-amber-500/20 to-orange-600/10 border-amber-400/30 hover:border-amber-400/60',
  scribbl: 'from-cyan-500/20 to-sky-600/10 border-cyan-400/30 hover:border-cyan-400/60',
  uno: 'from-rose-500/20 to-red-600/10 border-rose-400/30 hover:border-rose-400/60',
  bingo: 'from-violet-500/20 to-purple-600/10 border-violet-400/30 hover:border-violet-400/60',
  penfight: 'from-emerald-500/20 to-teal-600/10 border-emerald-400/30 hover:border-emerald-400/60',
  deskslide: 'from-pink-500/20 to-fuchsia-600/10 border-pink-400/30 hover:border-pink-400/60',
};

const GAME_TAGS: Record<GameType, string> = {
  ludo: 'Classic Board',
  scribbl: 'Draw & Guess',
  uno: 'Card Party',
  bingo: '75-Ball Live',
  penfight: 'Desk Physics',
  deskslide: '3-Piece Strategy',
};

interface LobbyHubProps {
  currentUser: User;
  games: GameMeta[];
  publicRooms: PublicRoomSummary[];
  onCreateRoom: (payload: {
    gameType: GameType;
    isPublic: boolean;
    name: string;
  }) => void;
  onJoinRoom: (code: string, spectate?: boolean) => void;
  onOpenFriends: () => void;
  onOpenLeaderboards: () => void;
}

export const LobbyHub: React.FC<LobbyHubProps> = ({
  currentUser,
  games,
  publicRooms,
  onCreateRoom,
  onJoinRoom,
  onOpenFriends,
  onOpenLeaderboards,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [selectedGame, setSelectedGame] = useState<GameType>('ludo');
  const [roomName, setRoomName] = useState('');
  const [isPublic, setIsPublic] = useState(true);

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRoom({
      gameType: selectedGame,
      isPublic,
      name: roomName.trim() || `${currentUser.displayName}'s Squad`,
    });
  };

  const livePlayerTotal = publicRooms.reduce((sum, r) => sum + r.playerCount, 0);

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6 space-y-6 animate-fade-up">
      {/* Hero Banner: Team Code + Create Room */}
      <div className="grid lg:grid-cols-[1.2fr_1fr] gap-5">
        <div className="glass-panel rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Fair Server RNG
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                {publicRooms.length} Public Room{publicRooms.length === 1 ? '' : 's'} • {livePlayerTotal} Playing
              </div>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white">
              Ready to play, {currentUser.displayName}? {currentUser.avatarEmoji}
            </h1>
            <p className="text-sm text-slate-300">
              Jump into a friend&apos;s room using a 6-character Team Code, or host a squad room and invite your friends!
            </p>
          </div>

          <form onSubmit={handleJoinSubmit} className="flex flex-wrap gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                maxLength={8}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="ENTER TEAM CODE (E.G. K7M2P9)"
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-950/90 border border-white/15 focus:border-cyan-400 outline-none text-sm font-mono tracking-widest uppercase text-white"
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-bold text-sm shadow-lg shadow-cyan-500/20 transition cursor-pointer"
            >
              Join Team
            </button>
            <button
              type="button"
              onClick={onOpenFriends}
              className="px-4 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-sm flex items-center gap-2 transition cursor-pointer"
            >
              <Users className="w-4 h-4 text-indigo-400" />
              Friends & DMs
            </button>
            <button
              type="button"
              onClick={onOpenLeaderboards}
              className="px-4 py-3 rounded-2xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 font-semibold text-sm flex items-center gap-2 transition cursor-pointer"
            >
              🏆 Leaderboards
            </button>
          </form>
        </div>

        {/* Create Room Card */}
        <form
          onSubmit={handleCreateSubmit}
          className="glass-panel rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" />
              Create Squad Room
            </h2>
            <div className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  isPublic ? 'bg-indigo-600 text-white' : 'text-slate-400'
                }`}
              >
                <Globe className="w-3 h-3" /> Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  !isPublic ? 'bg-indigo-600 text-white' : 'text-slate-400'
                }`}
              >
                <Lock className="w-3 h-3" /> Private
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGame(g.id)}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                  selectedGame === g.id
                    ? 'bg-indigo-500/20 border-indigo-400 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-300 hover:bg-slate-900'
                }`}
              >
                <span className="scale-75">{GAME_ICONS[g.id]}</span>
                <div>
                  <div className="text-xs font-bold">{g.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {g.minPlayers}-{g.maxPlayers} players
                  </div>
                </div>
              </button>
            ))}
          </div>

          <input
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Room name (optional)"
            className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-white/10 text-sm text-white focus:border-indigo-400 outline-none"
          />

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Room & Get Team Code
          </button>
        </form>
      </div>

      {/* 6 Game Showcase Cards */}
      <div>
        <h2 className="text-lg font-bold text-white mb-3">Choose Your Game</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {games.map((g) => (
            <div
              key={g.id}
              className={`group rounded-3xl bg-gradient-to-br ${GAME_BG[g.id]} border p-5 flex flex-col justify-between gap-4 transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-12 h-12 rounded-2xl bg-slate-950/70 border border-white/15 flex items-center justify-center group-hover:scale-110 transition-transform duration-200">
                    {GAME_ICONS[g.id]}
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-slate-950/55 border border-white/10 text-[10px] font-bold uppercase tracking-wider text-slate-200">
                    {GAME_TAGS[g.id]}
                  </span>
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">{g.name}</h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{g.tagline}</p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <span className="text-xs font-semibold text-slate-300">
                  {g.minPlayers}–{g.maxPlayers} Players
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onCreateRoom({
                      gameType: g.id,
                      isPublic: true,
                      name: `${currentUser.displayName}'s ${g.name}`,
                    })
                  }
                  className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer"
                >
                  Host {g.name}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Live Public Rooms */}
      <div className="glass-panel rounded-3xl p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <Globe className="w-4 h-4 text-cyan-400" />
            Live Public Rooms ({publicRooms.length})
          </h2>
          <span className="text-xs text-slate-400">Instant 1-click join or watch</span>
        </div>

        {publicRooms.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-400">
            No public rooms open right now — host one above and invite your friends!
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {publicRooms.map((r) => {
              const fillPct = Math.min(100, Math.round((r.playerCount / r.maxPlayers) * 100));
              return (
                <div
                  key={r.code}
                  className="p-4 rounded-2xl bg-slate-950/75 border border-white/10 hover:border-cyan-400/40 transition space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{r.name}</div>
                      <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                        <span className="text-cyan-300 font-semibold">{r.gameName}</span>
                        <span>•</span>
                        <span className="font-mono text-slate-300">{r.code}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinRoom(r.code, r.inProgress || r.playerCount >= r.maxPlayers)}
                      className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold shrink-0 cursor-pointer ${
                        r.inProgress || r.playerCount >= r.maxPlayers
                          ? 'bg-violet-600 hover:bg-violet-500'
                          : 'bg-indigo-600 hover:bg-indigo-500'
                      }`}
                    >
                      {r.inProgress || r.playerCount >= r.maxPlayers ? 'Watch' : 'Join'}
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-indigo-500 transition-all duration-300"
                        style={{ width: `${fillPct}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {r.playerCount}/{r.maxPlayers}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
