import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import {
  Gamepad2,
  Users,
  MessageCircle,
  LogOut,
  Bell,
  Check,
  X,
  Trophy,
  Volume2,
  VolumeX,
  Download,
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import {
  apiFetch,
  createSocketConnection,
  getStoredToken,
  setStoredToken,
} from './lib/api';
import { sound } from './lib/sound';
import {
  DirectMessage,
  FloatingReaction,
  FriendItem,
  GameMeta,
  GameType,
  PublicRoomSummary,
  RoomInvite,
  RoomState,
  User,
} from './types';
import { AuthScreen } from './components/AuthScreen';

const LobbyHub = lazy(() =>
  import('./components/LobbyHub').then((m) => ({ default: m.LobbyHub }))
);
const RoomArena = lazy(() =>
  import('./components/RoomArena').then((m) => ({ default: m.RoomArena }))
);
const SocialDrawer = lazy(() =>
  import('./components/SocialDrawer').then((m) => ({ default: m.SocialDrawer }))
);
const ProfileLeaderboardModal = lazy(() =>
  import('./components/ProfileLeaderboardModal').then((m) => ({
    default: m.ProfileLeaderboardModal,
  }))
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'error';
  onClick?: () => void;
}

function getSafeNotificationPermission(): NotificationPermission | 'unsupported' {
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export function App() {
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState<boolean>(true);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  const [games, setGames] = useState<GameMeta[]>([]);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [invites, setInvites] = useState<RoomInvite[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [socialOpen, setSocialOpen] = useState(false);
  const [socialTab, setSocialTab] = useState<'friends' | 'messages'>('friends');
  const [selectedDMFriendId, setSelectedDMFriendId] = useState<number | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileTab, setProfileTab] = useState<'profile' | 'leaderboard'>('profile');
  const [sfxMuted, setSfxMuted] = useState(() => sound.isMuted());
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosInstallHint, setShowIosInstallHint] = useState(false);
  const [updateBanner, setUpdateBanner] = useState<{ version: string; notes: string } | null>(null);
  const initialBuildIdRef = useRef<string | null>(null);

  const isIosBrowser =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window.navigator as unknown as { standalone?: boolean }).standalone;
  const [mutedFriendIds, setMutedFriendIds] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem('squadplay_muted_friends');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const mutedFriendsRef = useRef<number[]>(mutedFriendIds);
  useEffect(() => {
    mutedFriendsRef.current = mutedFriendIds;
    localStorage.setItem('squadplay_muted_friends', JSON.stringify(mutedFriendIds));
  }, [mutedFriendIds]);

  const toggleMuteFriend = useCallback((friendId: number) => {
    setMutedFriendIds((prev) =>
      prev.includes(friendId) ? prev.filter((id) => id !== friendId) : [...prev, friendId]
    );
  }, []);

  useEffect(() => {
    const onInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onInstallPrompt);
  }, []);

  // Detect new server deploys & Service Worker updates automatically
  useEffect(() => {
    const checkVersion = async () => {
      try {
        const res = await apiFetch<{ version: string; buildId: string; notes: string }>(
          '/api/version'
        );
        if (!initialBuildIdRef.current) {
          initialBuildIdRef.current = res.buildId;
        } else if (res.buildId !== initialBuildIdRef.current) {
          setUpdateBanner({ version: res.version, notes: res.notes });
        }
      } catch {
        // Ignore offline/transient check errors
      }
    };

    const onSwUpdate = () => {
      setUpdateBanner((prev) => prev || { version: 'New', notes: 'A fresh version of SquadPlay is ready!' });
    };
    const onVisibility = () => {
      if (!document.hidden) checkVersion();
    };

    checkVersion();
    const timer = setInterval(checkVersion, 5 * 60 * 1000);
    window.addEventListener('squadplay-update-available', onSwUpdate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener('squadplay-update-available', onSwUpdate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const pendingJoinRef = useRef<string | null>(
    new URLSearchParams(window.location.search).get('join')?.toUpperCase() || null
  );

  const pushToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info', onClick?: () => void) => {
      const id = `t-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone, onClick }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const notifyBackgroundTab = useCallback((title: string, body: string) => {
    if (
      typeof document !== 'undefined' &&
      document.hidden &&
      getSafeNotificationPermission() === 'granted'
    ) {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore browser notification restrictions
      }
    }
  }, []);

  // Load game catalog
  useEffect(() => {
    apiFetch<{ games: GameMeta[] }>('/api/games')
      .then((res) => setGames(res.games))
      .catch(() => {});
  }, []);

  // Verify existing token or HttpOnly session cookie on load
  useEffect(() => {
    apiFetch<{ user: User; token?: string }>('/api/auth/me')
      .then((res) => {
        if (res.token) {
          setStoredToken(res.token);
          setToken(res.token);
        }
        setUser(res.user);
      })
      .catch(() => {
        setStoredToken(null);
        setToken(null);
        setUser(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  // Connect Socket.IO once authenticated
  useEffect(() => {
    if (!token || !user) return;
    const s = createSocketConnection(token);
    setSocket(s);

    s.on('connect', () => {
      setConnected(true);
      if (pendingJoinRef.current) {
        const code = pendingJoinRef.current;
        pendingJoinRef.current = null;
        window.history.replaceState({}, '', '/');
        s.emit('join_room', { code }, (res: { ok: boolean; error?: string }) => {
          if (!res?.ok) pushToast(res?.error || `Could not join room ${code}`, 'error');
        });
      }
    });

    s.on('room_state', (nextRoom: RoomState | null) => {
      if (!nextRoom) {
        setRoom(null);
        return;
      }
      setRoom((prev) => ({
        ...nextRoom,
        chat: nextRoom.chat ?? prev?.chat ?? [],
      }));
    });

    s.on('public_rooms', (list: PublicRoomSummary[]) => {
      setPublicRooms(list);
    });

    s.on('friends_updated', (list: FriendItem[]) => {
      setFriends(list);
    });

    s.on('room_chat_message', (msg) => {
      setRoom((prev) => {
        if (!prev) return prev;
        if (prev.chat.some((c) => c.id === msg.id)) return prev;
        return { ...prev, chat: [...prev.chat.slice(-79), msg] };
      });
    });

    s.on('room_reaction', (ev: Omit<FloatingReaction, 'xPercent'>) => {
      const xPercent = 12 + Math.floor(Math.random() * 72);
      const item: FloatingReaction = { ...ev, xPercent };
      setReactions((prev) => [...prev.slice(-14), item]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== item.id));
      }, 2500);
    });

    s.on('room_invite', (inv: RoomInvite) => {
      sound.playPing();
      setInvites((prev) => [...prev.filter((i) => i.roomCode !== inv.roomCode), inv]);
      notifyBackgroundTab(
        `SquadPlay Invite from ${inv.fromUser.displayName}`,
        `Join ${inv.gameName} (Code: ${inv.roomCode})`
      );
    });

    s.on('friend_request_received', ({ from }: { from: User }) => {
      sound.playPing();
      pushToast(`${from.avatarEmoji} ${from.displayName} sent you a friend request!`, 'info', () => {
        setSocialTab('friends');
        setSocialOpen(true);
      });
      notifyBackgroundTab('New Friend Request', `${from.displayName} (@${from.username}) added you`);
    });

    s.on('new_dm', ({ message, fromUser }: { message: DirectMessage; fromUser: User }) => {
      if (message.sender_id !== user.id && !mutedFriendsRef.current.includes(fromUser.id)) {
        sound.playPing();
        notifyBackgroundTab(`Message from ${fromUser.displayName}`, message.content);
        pushToast(
          `💬 ${fromUser.displayName}: ${message.content.slice(0, 45)}`,
          'info',
          () => {
            setSelectedDMFriendId(fromUser.id);
            setSocialTab('messages');
            setSocialOpen(true);
          }
        );
      }
    });

    s.on('kicked_from_room', ({ reason }: { reason: string }) => {
      setRoom(null);
      pushToast(reason || 'You were removed from the room.', 'error');
    });

    s.on('room_toast', ({ message }: { message: string }) => {
      pushToast(message, 'info');
    });

    s.on('disconnect', () => {
      setConnected(false);
    });

    return () => {
      s.disconnect();
      setConnected(false);
      setSocket(null);
    };
  }, [token, user, pushToast]);

  const handleAuthenticated = (newToken: string, newUser: User) => {
    setStoredToken(newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    socket?.disconnect();
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setRoom(null);
  };

  const handleCreateRoom = (payload: { gameType: GameType; isPublic: boolean; name: string }) => {
    socket?.emit('create_room', payload, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Could not create room', 'error');
    });
  };

  const handleJoinRoom = (code: string, spectate = false) => {
    socket?.emit('join_room', { code, spectate }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Could not join room', 'error');
    });
  };

  const handleUpdateOptions = (options: Record<string, unknown>) => {
    socket?.emit('update_room_options', { options }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Failed to update settings', 'error');
    });
  };

  const handleAddBot = () => {
    socket?.emit('add_bot', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Failed to add AI bot', 'error');
    });
  };

  const handleSpectateToPlayer = () => {
    socket?.emit('spectate_to_player', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Could not join seat', 'error');
    });
  };

  const toggleMute = () => {
    const next = !sfxMuted;
    sound.setMuted(next);
    setSfxMuted(next);
  };

  const handleLeaveRoom = () => {
    socket?.emit('leave_room', {});
    setRoom(null);
  };

  const handleStartGame = () => {
    socket?.emit('start_game', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Could not start game', 'error');
    });
  };

  const handleReturnToLobby = () => {
    socket?.emit('return_to_lobby', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Failed', 'error');
    });
  };

  const handleChangeGame = (gameType: GameType, options?: Record<string, unknown>) => {
    socket?.emit('change_game', { gameType, options }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Failed to switch game', 'error');
    });
  };

  const handleKickMember = (targetUserId: number) => {
    socket?.emit('kick_member', { targetUserId }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) pushToast(res?.error || 'Could not kick player', 'error');
    });
  };

  const handleInviteFriend = (friendId: number, friendName: string) => {
    socket?.emit('invite_friend', { friendId }, (res: { ok: boolean; error?: string }) => {
      if (res?.ok) pushToast(`Invited ${friendName}!`, 'success');
      else pushToast(res?.error || 'Could not invite', 'error');
    });
  };

  const handleGameAction = (action: string, payload?: Record<string, unknown>) => {
    socket?.emit('game_action', { action, payload }, (res: { ok: boolean; error?: string }) => {
      if (res && !res.ok && res.error) {
        pushToast(res.error, 'error');
      }
    });
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-300 text-sm">
        Connecting to SquadPlay...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const pendingRequestsCount = friends.filter(
    (f) => f.status === 'pending' && f.direction === 'incoming'
  ).length;
  const unreadDMsCount = friends
    .filter((f) => f.status === 'accepted')
    .reduce((sum, f) => sum + f.unreadDMs, 0);

  return (
    <div className="min-h-dvh flex flex-col overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-950/80 backdrop-blur-xl border-b border-white/10 pt-[env(safe-area-inset-top)]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
              <Gamepad2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-display font-bold text-lg leading-none text-white flex items-center gap-2">
                <span>
                  Squad<span className="text-cyan-400">Play</span>
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                    connected
                      ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  {connected ? 'Live' : 'Sync'}
                </span>
              </div>
              <div className="text-[10px] text-slate-400 hidden sm:block">
                Ludo • Scribbl • UNO • Bingo • Pen Fight • Desk Slide • Word Hunt
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {(installPrompt || isIosBrowser) && (
              <button
                type="button"
                onClick={async () => {
                  if (installPrompt) {
                    await installPrompt.prompt();
                    await installPrompt.userChoice;
                    setInstallPrompt(null);
                  } else {
                    setShowIosInstallHint((v) => !v);
                  }
                }}
                className="px-2.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer"
                title="Install SquadPlay App"
                aria-label="Install SquadPlay App"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}
            {getSafeNotificationPermission() === 'default' && (
              <button
                type="button"
                onClick={() => {
                  Notification.requestPermission().then((perm) => {
                    if (perm === 'granted') pushToast('Desktop notifications enabled!', 'success');
                  });
                }}
                className="hidden sm:flex p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-amber-300 cursor-pointer"
                title="Enable background tab notifications"
                aria-label="Enable background tab notifications"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 cursor-pointer"
              title={sfxMuted ? 'Unmute Sound Effects' : 'Mute Sound Effects'}
              aria-label={sfxMuted ? 'Unmute Sound Effects' : 'Mute Sound Effects'}
            >
              {sfxMuted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
            </button>

            <button
              type="button"
              onClick={() => {
                setProfileTab('leaderboard');
                setProfileOpen(true);
              }}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              title="Leaderboards & Stats"
            >
              <Trophy className="w-4 h-4 text-amber-400" />
              <span className="hidden md:inline">Ranks</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSocialTab('friends');
                setSocialOpen(true);
              }}
              className="relative px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">Friends</span>
              {pendingRequestsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black">
                  {pendingRequestsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setSocialTab('messages');
                setSocialOpen(true);
              }}
              className="relative px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-indigo-400" />
              <span className="hidden sm:inline">Messages</span>
              {unreadDMsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                  {unreadDMsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setProfileTab('profile');
                setProfileOpen(true);
              }}
              className="flex items-center gap-2 pl-2 border-l border-white/10 hover:opacity-85 cursor-pointer"
              title="My Profile & Stats"
            >
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-sm"
                style={{ backgroundColor: user.avatarColor }}
              >
                {user.avatarEmoji}
              </div>
              <div className="hidden md:block text-left text-xs">
                <div className="font-bold text-white leading-tight">{user.displayName}</div>
                <div className="text-slate-400 text-[10px]">@{user.username}</div>
              </div>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[60vh] flex items-center justify-center text-slate-400 text-sm">
              Loading arena...
            </div>
          }
        >
          {room ? (
            <RoomArena
              room={room}
              currentUser={user}
              games={games}
              friends={friends}
              socket={socket}
              reactions={reactions}
              onLeaveRoom={handleLeaveRoom}
              onStartGame={handleStartGame}
              onReturnToLobby={handleReturnToLobby}
              onChangeGame={handleChangeGame}
              onUpdateOptions={handleUpdateOptions}
              onAddBot={handleAddBot}
              onKickMember={handleKickMember}
              onSpectateToPlayer={handleSpectateToPlayer}
              onInviteFriend={handleInviteFriend}
              onGameAction={handleGameAction}
              onSendChat={(text) => socket?.emit('room_chat', { text })}
              onSendReaction={(emoji) => socket?.emit('room_reaction', { emoji })}
              onToast={pushToast}
            />
          ) : (
            <LobbyHub
              currentUser={user}
              games={games}
              publicRooms={publicRooms}
              onCreateRoom={handleCreateRoom}
              onJoinRoom={handleJoinRoom}
              onOpenFriends={() => {
                setSocialTab('friends');
                setSocialOpen(true);
              }}
              onOpenLeaderboards={() => {
                setProfileTab('leaderboard');
                setProfileOpen(true);
              }}
            />
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {/* Profile, Stats & Leaderboards Modal */}
        <ProfileLeaderboardModal
          open={profileOpen}
          initialTab={profileTab}
          onClose={() => setProfileOpen(false)}
          currentUser={user}
          onUserUpdated={setUser}
          onToast={pushToast}
        />

        {/* Social Drawer (Friends + Personal Messages) */}
        <SocialDrawer
          open={socialOpen}
          initialTab={socialTab}
          onClose={() => setSocialOpen(false)}
          currentUser={user}
          friends={friends}
          socket={socket}
          activeRoomCode={room?.code || null}
          selectedFriendId={selectedDMFriendId}
          onSelectFriendId={setSelectedDMFriendId}
          mutedFriendIds={mutedFriendIds}
          onToggleMuteFriend={toggleMuteFriend}
          onToast={pushToast}
        />
      </Suspense>

      {/* iOS Add to Home Screen Guide */}
      {showIosInstallHint && (
        <div className="fixed bottom-4 left-3.5 right-3.5 sm:max-w-sm z-50 rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-cyan-400/50 p-4 shadow-2xl flex items-start justify-between gap-3 animate-pop-in">
          <div className="text-xs text-slate-200 space-y-1">
            <div className="font-bold text-white">Install SquadPlay on iPhone / iPad</div>
            <p className="text-slate-300">
              Tap Safari&apos;s <span className="font-bold text-cyan-300">Share</span> button at the bottom, then choose{' '}
              <span className="font-bold text-white">&quot;Add to Home Screen&quot;</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowIosInstallHint(false)}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
            aria-label="Close iOS install instructions"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* App Update Available Banner */}
      {updateBanner && (
        <div className="fixed top-16 left-3.5 right-3.5 sm:left-auto sm:right-4 sm:max-w-sm z-50 rounded-2xl bg-indigo-950/95 backdrop-blur-xl border border-cyan-400/50 p-3.5 shadow-2xl flex items-center justify-between gap-3 animate-pop-in">
          <div className="min-w-0">
            <div className="text-xs font-bold text-white">
              ✨ SquadPlay Update Available ({updateBanner.version})
            </div>
            <div className="text-[11px] text-cyan-200 truncate">{updateBanner.notes}</div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={async () => {
                if ('serviceWorker' in navigator) {
                  const reg = await navigator.serviceWorker.getRegistration();
                  reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
                }
                window.location.reload();
              }}
              className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-extrabold cursor-pointer"
            >
              Update
            </button>
            <button
              type="button"
              onClick={() => setUpdateBanner(null)}
              className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
              aria-label="Dismiss update banner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Live Room Invite Cards */}
      {invites.length > 0 && (
        <div className="fixed bottom-3.5 left-3.5 right-3.5 sm:right-auto sm:max-w-sm z-50 space-y-2">
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="rounded-2xl bg-slate-900/95 backdrop-blur-xl border border-cyan-400/50 p-4 shadow-2xl flex items-center justify-between gap-3 animate-pop-in"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/20 flex items-center justify-center text-cyan-300 shrink-0">
                  <Bell className="w-5 h-5 animate-bounce" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">
                    {inv.fromUser.avatarEmoji} {inv.fromUser.displayName} invited you!
                  </div>
                  <div className="text-[11px] text-cyan-300 truncate">
                    {inv.gameName} • Code: {inv.roomCode}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    handleJoinRoom(inv.roomCode);
                    setInvites((prev) => prev.filter((i) => i.id !== inv.id));
                  }}
                  className="p-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                  title="Accept & Join"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setInvites((prev) => prev.filter((i) => i.id !== inv.id))}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="Dismiss"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Toasts */}
      <div className="fixed bottom-3.5 left-3.5 right-3.5 sm:left-auto sm:right-4 sm:max-w-xs z-50 space-y-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            onClick={t.onClick}
            className={`pointer-events-auto rounded-2xl px-4 py-3 text-xs font-semibold shadow-2xl border backdrop-blur-xl transition animate-pop-in ${
              t.onClick ? 'cursor-pointer' : ''
            } ${
              t.tone === 'error'
                ? 'bg-rose-950/90 border-rose-500/50 text-rose-100'
                : t.tone === 'success'
                  ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-100'
                  : 'bg-slate-900/95 border-white/15 text-slate-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

export default App;
