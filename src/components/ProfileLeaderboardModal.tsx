import React, { useEffect, useState } from 'react';
import { X, Trophy, Award, User as UserIcon, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { BadgeItem, GameType, LeaderboardEntry, PlayerStat, User } from '../types';

const AVATAR_EMOJIS = ['🎮', '🦊', '🐼', '🐯', '🐸', '🐙', '🦄', '👾', '🤖', '🧙', '🥷', '👑'];
const AVATAR_COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#ef4444'];

interface ProfileLeaderboardModalProps {
  open: boolean;
  initialTab?: 'profile' | 'leaderboard';
  onClose: () => void;
  currentUser: User;
  onUserUpdated: (u: User) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ProfileLeaderboardModal: React.FC<ProfileLeaderboardModalProps> = ({
  open,
  initialTab = 'profile',
  onClose,
  currentUser,
  onUserUpdated,
  onToast,
}) => {
  const [tab, setTab] = useState<'profile' | 'leaderboard'>(initialTab);
  const [stats, setStats] = useState<PlayerStat[]>([]);
  const [badges, setBadges] = useState<BadgeItem[]>([]);
  const [lbFilter, setLbFilter] = useState<'overall' | GameType>('overall');
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const [displayName, setDisplayName] = useState(currentUser.displayName);
  const [avatarEmoji, setAvatarEmoji] = useState(currentUser.avatarEmoji);
  const [avatarColor, setAvatarColor] = useState(currentUser.avatarColor);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDisplayName(currentUser.displayName);
    setAvatarEmoji(currentUser.avatarEmoji);
    setAvatarColor(currentUser.avatarColor);
  }, [currentUser]);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    if (tab === 'profile') {
      apiFetch<{ stats: PlayerStat[]; badges: BadgeItem[] }>('/api/stats/me')
        .then((res) => {
          setStats(res.stats);
          setBadges(res.badges);
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      apiFetch<{ entries: LeaderboardEntry[] }>(`/api/leaderboard?game=${lbFilter}`)
        .then((res) => setLbEntries(res.entries))
        .catch(() => {})
        .finally(() => setLoading(false));
    }
  }, [open, tab, lbFilter]);

  if (!open) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: User }>('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({ displayName, avatarEmoji, avatarColor }),
      });
      onUserUpdated(res.user);
      onToast('Profile updated!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update profile', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3.5 sm:p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh] animate-pop-in">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === 'profile' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserIcon className="w-4 h-4" />
              Profile & Stats
            </button>
            <button
              type="button"
              onClick={() => setTab('leaderboard')}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer ${
                tab === 'leaderboard'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Trophy className="w-4 h-4 text-amber-300" />
              Leaderboards
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'profile' ? (
            <>
              <form
                onSubmit={saveProfile}
                className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 space-y-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0"
                    style={{ backgroundColor: avatarColor }}
                  >
                    {avatarEmoji}
                  </div>
                  <div className="flex-1">
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white font-semibold outline-none focus:border-indigo-400"
                    />
                    <div className="text-[11px] text-slate-400 mt-1">@{currentUser.username}</div>
                  </div>
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setAvatarEmoji(em)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                        avatarEmoji === em ? 'bg-indigo-500/30 ring-2 ring-indigo-400' : 'bg-slate-800/70'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                  <div className="w-px bg-white/10 mx-1" />
                  {AVATAR_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setAvatarColor(col)}
                      className={`w-7 h-7 rounded-full cursor-pointer ${
                        avatarColor === col ? 'ring-2 ring-white scale-110' : 'opacity-75'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </form>

              {/* Trophy Badges */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-amber-400" />
                  Trophy Badges ({badges.length})
                </div>
                {badges.length === 0 ? (
                  <div className="text-xs text-slate-400 bg-slate-950/50 rounded-2xl p-3 border border-white/5">
                    Win your first match to start unlocking trophy badges!
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {badges.map((b) => (
                      <div
                        key={b.id}
                        className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-200 text-xs font-bold flex items-center gap-1.5"
                      >
                        <span>{b.emoji}</span>
                        <span>{b.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Per-Game Stats */}
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Per-Game Performance
                </div>
                {loading ? (
                  <div className="text-xs text-slate-400">Loading stats...</div>
                ) : stats.length === 0 ? (
                  <div className="text-xs text-slate-400 bg-slate-950/50 rounded-2xl p-4 border border-white/5">
                    No completed matches yet. Play Ludo, Scribbl, UNO, or Bingo to track your ELO & win rate!
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {stats.map((s) => {
                      const winRate =
                        s.games_played > 0 ? Math.round((s.wins / s.games_played) * 100) : 0;
                      return (
                        <div
                          key={s.game_type}
                          className="p-3.5 rounded-2xl bg-slate-950/60 border border-white/10 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-sm font-bold text-white uppercase">{s.game_type}</div>
                            <div className="text-xs text-slate-400">
                              {s.wins}W / {s.games_played}G • {winRate}% win rate
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-base font-extrabold text-amber-300">{s.elo}</div>
                            <div className="text-[10px] text-slate-400 uppercase">ELO</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {(['overall', 'ludo', 'scribbl', 'uno', 'bingo', 'penfight', 'deskslide', 'wordhunt'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setLbFilter(g)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase cursor-pointer ${
                      lbFilter === g
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="text-xs text-slate-400 py-6 text-center">Loading leaderboard...</div>
              ) : lbEntries.length === 0 ? (
                <div className="text-xs text-slate-400 py-8 text-center bg-slate-950/50 rounded-2xl border border-white/5">
                  No ranked matches recorded yet for this category!
                </div>
              ) : (
                <div className="space-y-2">
                  {lbEntries.map((entry) => (
                    <div
                      key={entry.userId}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                        entry.userId === currentUser.id
                          ? 'bg-indigo-500/15 border-indigo-400/50'
                          : 'bg-slate-950/60 border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-6 text-center font-black text-sm text-amber-300">
                          #{entry.rank}
                        </span>
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                          style={{ backgroundColor: entry.avatarColor }}
                        >
                          {entry.avatarEmoji}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {entry.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {entry.wins} wins • {entry.winRate}% WR ({entry.gamesPlayed} games)
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-extrabold text-cyan-300">{entry.elo}</div>
                        <div className="text-[10px] text-slate-400">ELO</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
