import React, { useState } from 'react';
import { Gamepad2, Sparkles, ShieldCheck, Users } from 'lucide-react';
import { apiFetch, getSavedUsernameCookie, setSavedUsernameCookie } from '../lib/api';
import { User } from '../types';

const AVATAR_EMOJIS = ['🎮', '🦊', '🐼', '🐯', '🐸', '🐙', '🦄', '👾', '🤖', '🧙', '🥷', '👑'];
const AVATAR_COLORS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6', '#ef4444'];

interface AuthScreenProps {
  onAuthenticated: (token: string, user: User) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onAuthenticated }) => {
  const savedUser = getSavedUsernameCookie();
  const [mode, setMode] = useState<'login' | 'register'>(savedUser ? 'login' : 'register');
  const [username, setUsername] = useState(savedUser);
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🎮');
  const [avatarColor, setAvatarColor] = useState('#6366f1');
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'register') {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            username,
            displayName: displayName || username,
            password,
            avatarEmoji,
            avatarColor,
            remember: rememberMe,
          }),
        });
        if (rememberMe) setSavedUsernameCookie(res.user.username);
        onAuthenticated(res.token, res.user);
      } else {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ username, password, remember: rememberMe }),
        });
        if (rememberMe) setSavedUsernameCookie(res.user.username);
        onAuthenticated(res.token, res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center px-3.5 py-5 sm:p-6 animate-fade-up">
      <div className="w-full max-w-4xl grid md:grid-cols-2 gap-5 sm:gap-6 items-center">
        <div className="space-y-4 p-1 sm:p-3">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            6 Fair Multiplayer Games in One Hub
          </div>
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-white">
            Squad<span className="text-transparent bg-clip-text bg-gradient-to-r from-indigo-400 via-cyan-400 to-purple-400">Play</span>
          </h1>
          <p className="text-slate-300 text-sm sm:text-base leading-relaxed">
            Play <span className="text-amber-300 font-semibold">Ludo</span>,{' '}
            <span className="text-cyan-300 font-semibold">Scribbl</span>,{' '}
            <span className="text-rose-300 font-semibold">UNO</span>,{' '}
            <span className="text-violet-300 font-semibold">Bingo</span>,{' '}
            <span className="text-emerald-300 font-semibold">Pen Fight</span> &amp;{' '}
            <span className="text-pink-300 font-semibold">Desk Slide</span> with your online friends.
          </p>

          {/* Live Interactive Player Badge Preview */}
          <div className="glass-panel rounded-2xl p-4 flex items-center justify-between gap-3 animate-gentle-float">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shadow-lg ring-2 ring-white/20 transition-all duration-200 shrink-0"
                style={{ backgroundColor: avatarColor }}
              >
                {avatarEmoji}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white truncate">
                  {displayName.trim() || username.trim() || 'Your Player Name'}
                </div>
                <div className="text-xs text-slate-400 truncate">
                  @{username.trim() || 'username'} • ELO 1000
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Ready
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="glass-panel rounded-2xl p-3.5">
              <ShieldCheck className="w-5 h-5 text-emerald-400 mb-1.5" />
              <div className="text-sm font-semibold text-white">100% Server-Fair</div>
              <div className="text-xs text-slate-400">Crypto RNG + verifiable fairness logs</div>
            </div>
            <div className="glass-panel rounded-2xl p-3.5">
              <Users className="w-5 h-5 text-cyan-400 mb-1.5" />
              <div className="text-sm font-semibold text-white">Voice, Friends & DMs</div>
              <div className="text-xs text-slate-400">Push-to-talk voice, invites & personal chat</div>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="glass-panel rounded-3xl p-4 sm:p-6 md:p-8 shadow-2xl space-y-4"
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center text-xl shadow-lg"
                style={{ backgroundColor: avatarColor }}
              >
                {avatarEmoji}
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">
                  {mode === 'register' ? 'Create Player Profile' : 'Welcome Back'}
                </h2>
                <p className="text-xs text-slate-400">
                  {mode === 'register' ? 'Takes 5 seconds — no email needed' : 'Sign in to your squad'}
                </p>
              </div>
            </div>
            <Gamepad2 className="w-6 h-6 text-indigo-400" />
          </div>

          <div className="grid grid-cols-2 bg-slate-950/70 p-1 rounded-xl border border-white/10">
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'register' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                mode === 'login' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 px-3.5 py-2.5 text-sm">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. alex_99"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-white/10 focus:border-indigo-400 outline-none text-sm text-white"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Display Name (optional)
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How friends see you"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-white/10 focus:border-indigo-400 outline-none text-sm text-white"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 4 characters"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-white/10 focus:border-indigo-400 outline-none text-sm text-white"
              />
            </div>

            {mode === 'register' && (
              <div className="space-y-2 pt-1">
                <label className="block text-xs font-medium text-slate-300">Pick Avatar & Badge</label>
                <div className="flex flex-wrap gap-1.5">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setAvatarEmoji(em)}
                      className={`w-8 h-8 rounded-lg text-base flex items-center justify-center transition cursor-pointer ${
                        avatarEmoji === em
                          ? 'bg-indigo-500/30 ring-2 ring-indigo-400'
                          : 'bg-slate-800/70 hover:bg-slate-700'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 pt-1">
                  {AVATAR_COLORS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setAvatarColor(col)}
                      className={`w-6 h-6 rounded-full transition cursor-pointer ${
                        avatarColor === col ? 'ring-2 ring-white scale-110' : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded accent-indigo-500 w-4 h-4 cursor-pointer"
            />
            Keep me logged in for 30 days (saved via secure cookie)
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-white font-semibold text-sm shadow-lg shadow-indigo-500/25 transition disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Connecting...' : mode === 'register' ? 'Enter SquadPlay' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
