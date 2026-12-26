import React, { useState } from 'react';
import {
  Plus,
  Hash,
  Globe,
  Lock,
  Users,
  ShieldCheck,
  Sparkles,
  Trophy,
  Play,
} from 'lucide-react';
import { GameMeta, GameType, PublicRoomSummary, User } from '../types';

const GAME_IMAGES: Record<GameType, string> = {
  ludo: '/games/ludo.webp',
  scribbl: '/games/scribbl.webp',
  uno: '/games/uno.webp',
  bingo: '/games/bingo.webp',
  penfight: '/games/penfight.webp',
  deskslide: '/games/deskslide.webp',
  wordhunt: '/games/wordhunt.webp',
};

const GAME_TAGS: Record<GameType, string> = {
  ludo: 'Classic Board',
  scribbl: 'Draw & Guess',
  uno: 'Card Party',
  bingo: '75-Ball Live',
  penfight: 'Desk Physics',
  deskslide: '3-Piece Strategy',
  wordhunt: 'Word Grid',
};

const GAME_ACCENTS: Record<GameType, string> = {
  ludo: 'border-amber-400/25 hover:border-amber-400/60',
  scribbl: 'border-cyan-400/25 hover:border-cyan-400/60',
  uno: 'border-rose-400/25 hover:border-rose-400/60',
  bingo: 'border-violet-400/25 hover:border-violet-400/60',
  penfight: 'border-emerald-400/25 hover:border-emerald-400/60',
  deskslide: 'border-pink-400/25 hover:border-pink-400/60',
  wordhunt: 'border-teal-400/25 hover:border-teal-400/60',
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
    <div className="max-w-6xl mx-auto px-3.5 py-4 sm:p-6 space-y-5 sm:space-y-6 animate-fade-up">
      {/* Clean Hero: Join Team Code + Quick Actions + Create Room */}
      <div className="grid lg:grid-cols-[1.15fr_1fr] gap-4 sm:gap-5 items-stretch">
        <div className="glass-panel rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                Fair Server RNG
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-200 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" aria-hidden="true" />
                {publicRooms.length} Public Room{publicRooms.length === 1 ? '' : 's'} • {livePlayerTotal} Online
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Welcome back, {currentUser.displayName} {currentUser.avatarEmoji}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
              Enter a 6-character Team Code to join your friends instantly, or pick any game below to start a new room.
            </p>
          </div>

          <div className="space-y-3">
            <form onSubmit={handleJoinSubmit} className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <label htmlFor="team-code-input" className="sr-only">
                  Team Code
                </label>
                <Hash className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" aria-hidden="true" />
                <input
                  id="team-code-input"
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="ENTER TEAM CODE (E.G. K7M2P9)"
                  className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-2xl bg-slate-950/90 border border-white/15 focus:border-cyan-400 outline-none text-sm font-mono tracking-widest uppercase text-white placeholder:text-slate-500"
                />
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-6 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white font-bold text-sm shadow-lg shadow-cyan-500/20 transition cursor-pointer shrink-0"
              >
                Join Team
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onOpenFriends}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-semibold text-xs sm:text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <Users className="w-4 h-4 text-indigo-400" aria-hidden="true" />
                Friends &amp; Personal Messages
              </button>
              <button
                type="button"
                onClick={onOpenLeaderboards}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 text-amber-200 font-semibold text-xs sm:text-sm flex items-center gap-2 transition cursor-pointer"
              >
                <Trophy className="w-4 h-4 text-amber-300" aria-hidden="true" />
                Leaderboards &amp; Stats
              </button>
            </div>
          </div>
        </div>

        {/* Streamlined Create Squad Room */}
        <form
          onSubmit={handleCreateSubmit}
          className="glass-panel rounded-3xl p-4 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-400" aria-hidden="true" />
              Create Squad Room
            </h2>
            <div
              role="group"
              aria-label="Room Visibility"
              className="flex items-center gap-1 bg-slate-950/80 p-1 rounded-xl border border-white/10"
            >
              <button
                type="button"
                onClick={() => setIsPublic(true)}
                aria-pressed={isPublic}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  isPublic ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-3 h-3" aria-hidden="true" /> Public
              </button>
              <button
                type="button"
                onClick={() => setIsPublic(false)}
                aria-pressed={!isPublic}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                  !isPublic ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Lock className="w-3 h-3" aria-hidden="true" /> Private
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGame(g.id)}
                aria-pressed={selectedGame === g.id}
                className={`p-2 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                  selectedGame === g.id
                    ? 'bg-indigo-500/25 border-indigo-400 text-white shadow'
                    : 'bg-slate-950/60 border-white/10 text-slate-300 hover:bg-slate-900'
                }`}
              >
                <img
                  src={GAME_IMAGES[g.id]}
                  alt=""
                  className="w-9 h-9 rounded-lg object-cover shrink-0 border border-white/10"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{g.name}</div>
                  <div className="text-[10px] text-slate-400">
                    {g.minPlayers}–{g.maxPlayers}p
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div>
            <label htmlFor="room-name-input" className="sr-only">
              Room Name
            </label>
            <input
              id="room-name-input"
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Room name (optional, e.g. Friday Night)"
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-950/80 border border-white/10 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400 outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-500 hover:from-indigo-400 hover:to-purple-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-500/25 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Create Room &amp; Get Team Code
          </button>
        </form>
      </div>

      {/* Visual 6-Game Gallery */}
      <section aria-labelledby="choose-game-heading">
        <div className="flex items-center justify-between mb-3.5">
          <h2 id="choose-game-heading" className="text-lg sm:text-xl font-bold text-white">
            All Games ({games.length})
          </h2>
          <span className="text-xs text-slate-400">Click any game to host instantly</span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {games.map((g) => (
            <article
              key={g.id}
              className={`group glass-panel rounded-3xl overflow-hidden border ${GAME_ACCENTS[g.id]} flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:shadow-2xl`}
            >
              <div className="relative aspect-video overflow-hidden bg-slate-950">
                <img
                  src={GAME_IMAGES[g.id]}
                  alt={`${g.name} 3D game artwork`}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/20 to-transparent" />
                <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/15 text-[10px] font-bold uppercase tracking-wider text-slate-100">
                  {GAME_TAGS[g.id]}
                </span>
                <span className="absolute bottom-2.5 right-3 px-2.5 py-0.5 rounded-full bg-slate-950/75 backdrop-blur-md border border-white/10 text-[11px] font-semibold text-slate-200">
                  {g.minPlayers}–{g.maxPlayers} Players
                </span>
              </div>

              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-white">{g.name}</h3>
                  <p className="text-xs text-slate-300 mt-0.5 line-clamp-2 leading-relaxed">
                    {g.tagline}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Host a ${g.name} room`}
                  onClick={() =>
                    onCreateRoom({
                      gameType: g.id,
                      isPublic: true,
                      name: `${currentUser.displayName}'s ${g.name}`,
                    })
                  }
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 shadow cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  Host {g.name}
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Live Public Rooms */}
      <section aria-labelledby="public-rooms-heading" className="glass-panel rounded-3xl p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 id="public-rooms-heading" className="text-base font-bold text-white flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <Globe className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            Live Public Rooms ({publicRooms.length})
          </h2>
          <span className="text-xs text-slate-400">1-click join or watch</span>
        </div>

        {publicRooms.length === 0 ? (
          <div className="text-center py-8 text-sm text-slate-400">
            No public rooms open right now — host one above and invite your friends!
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {publicRooms.map((r) => {
              const fillPct = Math.min(100, Math.round((r.playerCount / r.maxPlayers) * 100));
              const isWatch = r.inProgress || r.playerCount >= r.maxPlayers;
              return (
                <div
                  key={r.code}
                  className="p-3.5 rounded-2xl bg-slate-950/75 border border-white/10 hover:border-cyan-400/40 transition space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={GAME_IMAGES[r.gameType]}
                        alt=""
                        className="w-10 h-10 rounded-xl object-cover shrink-0 border border-white/10"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{r.name}</div>
                        <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                          <span className="text-cyan-300 font-semibold">{r.gameName}</span>
                          <span>•</span>
                          <span className="font-mono text-slate-300">{r.code}</span>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinRoom(r.code, isWatch)}
                      className={`min-h-[38px] px-3.5 py-2 rounded-xl text-white text-xs font-bold shrink-0 cursor-pointer ${
                        isWatch
                          ? 'bg-violet-600 hover:bg-violet-500'
                          : 'bg-indigo-600 hover:bg-indigo-500'
                      }`}
                    >
                      {isWatch ? 'Watch' : 'Join'}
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
      </section>
    </div>
  );
};
