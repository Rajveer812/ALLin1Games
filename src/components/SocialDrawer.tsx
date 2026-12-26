import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  UserPlus,
  Check,
  Trash2,
  Send,
  MessageCircle,
  Users,
  Search,
  Sparkles,
  ArrowLeft,
  Bell,
  BellOff,
} from 'lucide-react';
import { Socket } from 'socket.io-client';
import { apiFetch } from '../lib/api';
import { DirectMessage, FriendItem, User } from '../types';
import { EmojiPickerButton } from './EmojiPickerButton';

const DM_QUICK_REACTIONS = ['❤️', '😂', '🔥', '👍', '😮'];

interface SocialDrawerProps {
  open: boolean;
  initialTab?: 'friends' | 'messages';
  onClose: () => void;
  currentUser: User;
  friends: FriendItem[];
  socket: Socket | null;
  activeRoomCode: string | null;
  selectedFriendId: number | null;
  onSelectFriendId: (id: number | null) => void;
  mutedFriendIds: number[];
  onToggleMuteFriend: (friendId: number) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const SocialDrawer: React.FC<SocialDrawerProps> = ({
  open,
  initialTab = 'friends',
  onClose,
  currentUser,
  friends,
  socket,
  activeRoomCode,
  selectedFriendId,
  onSelectFriendId,
  mutedFriendIds,
  onToggleMuteFriend,
  onToast,
}) => {
  const [tab, setTab] = useState<'friends' | 'messages'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Array<User & { online: boolean }>>([]);
  const [addUsername, setAddUsername] = useState('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [dmText, setDmText] = useState('');
  const [loadingDMs, setLoadingDMs] = useState(false);
  const [friendTyping, setFriendTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (selectedFriendId) {
      setTab('messages');
    }
  }, [selectedFriendId]);

  const acceptedFriends = friends.filter((f) => f.status === 'accepted');
  const incomingRequests = friends.filter((f) => f.status === 'pending' && f.direction === 'incoming');
  const outgoingRequests = friends.filter((f) => f.status === 'pending' && f.direction === 'outgoing');
  const totalUnread = acceptedFriends.reduce((sum, f) => sum + f.unreadDMs, 0);

  const activeDMFriend = acceptedFriends.find((f) => f.user.id === selectedFriendId) || null;

  // Search users live
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ users: Array<User & { online: boolean }> }>(
          `/api/users/search?q=${encodeURIComponent(q)}`
        );
        setSearchResults(res.users);
      } catch {
        setSearchResults([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load DM thread when friend is selected
  useEffect(() => {
    if (!open || tab !== 'messages' || !selectedFriendId) return;
    let cancelled = false;
    setLoadingDMs(true);
    apiFetch<{ messages: DirectMessage[] }>(`/api/dms/${selectedFriendId}`)
      .then((res) => {
        if (!cancelled) {
          setMessages(res.messages);
          socket?.emit('mark_dm_read', { friendId: selectedFriendId });
        }
      })
      .catch((err) => onToast(err.message, 'error'))
      .finally(() => {
        if (!cancelled) setLoadingDMs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, selectedFriendId, socket, onToast]);

  // Listen for live DMs & typing indicators
  useEffect(() => {
    if (!socket) return;
    const onNewDM = ({ message }: { message: DirectMessage }) => {
      const involvesActive =
        selectedFriendId &&
        ((message.sender_id === selectedFriendId && message.receiver_id === currentUser.id) ||
          (message.sender_id === currentUser.id && message.receiver_id === selectedFriendId));
      if (involvesActive) {
        if (message.sender_id === selectedFriendId) setFriendTyping(false);
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
        if (open && tab === 'messages' && message.sender_id === selectedFriendId) {
          socket.emit('mark_dm_read', { friendId: selectedFriendId });
        }
      }
    };
    const onTyping = ({ fromUserId, typing }: { fromUserId: number; typing: boolean }) => {
      if (fromUserId === selectedFriendId) {
        setFriendTyping(typing);
      }
    };
    const onReactionUpdated = ({
      messageId,
      reactions,
    }: {
      messageId: number;
      reactions: Array<{ user_id: number; emoji: string }>;
    }) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions } : m))
      );
    };
    socket.on('new_dm', onNewDM);
    socket.on('dm_typing', onTyping);
    socket.on('dm_reaction_updated', onReactionUpdated);
    return () => {
      socket.off('new_dm', onNewDM);
      socket.off('dm_typing', onTyping);
      socket.off('dm_reaction_updated', onReactionUpdated);
    };
  }, [socket, selectedFriendId, currentUser.id, open, tab]);

  useEffect(() => {
    setFriendTyping(false);
  }, [selectedFriendId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!open) return null;

  const sendFriendRequest = async (username: string) => {
    try {
      const res = await apiFetch<{ ok: boolean; status: string }>('/api/friends/request', {
        method: 'POST',
        body: JSON.stringify({ username }),
      });
      onToast(
        res.status === 'accepted' ? `You and @${username} are now friends!` : `Friend request sent to @${username}`,
        'success'
      );
      setAddUsername('');
      setSearchQuery('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add friend', 'error');
    }
  };

  const acceptRequest = async (friendshipId: number) => {
    try {
      await apiFetch(`/api/friends/${friendshipId}/accept`, { method: 'POST' });
      onToast('Friend request accepted!', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to accept', 'error');
    }
  };

  const removeFriendship = async (friendshipId: number) => {
    try {
      await apiFetch(`/api/friends/${friendshipId}`, { method: 'DELETE' });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to remove', 'error');
    }
  };

  const inviteFriendToRoom = (friendId: number, friendName: string) => {
    if (!socket || !activeRoomCode) {
      onToast('Join or create a room first to invite friends!', 'info');
      return;
    }
    socket.emit('invite_friend', { friendId }, (res: { ok: boolean; error?: string }) => {
      if (res?.ok) onToast(`Invite sent to ${friendName}!`, 'success');
      else onToast(res?.error || 'Could not send invite', 'error');
    });
  };

  const sendDM = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriendId || !dmText.trim()) return;
    const text = dmText.trim();
    setDmText('');
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    socket?.emit('dm_typing', { toUserId: selectedFriendId, typing: false });
    try {
      await apiFetch(`/api/dms/${selectedFriendId}`, {
        method: 'POST',
        body: JSON.stringify({ content: text }),
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send message', 'error');
    }
  };

  const reactToDM = async (messageId: number, emoji: string) => {
    try {
      await apiFetch(`/api/dms/${messageId}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to react', 'error');
    }
  };

  const handleDmInputChange = (val: string) => {
    setDmText(val);
    if (!socket || !selectedFriendId) return;
    socket.emit('dm_typing', { toUserId: selectedFriendId, typing: val.trim().length > 0 });
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (val.trim().length > 0) {
      typingTimeoutRef.current = setTimeout(() => {
        socket.emit('dm_typing', { toUserId: selectedFriendId, typing: false });
      }, 1800);
    }
  };

  const renderPresenceLabel = (presence: string) => {
    if (presence === 'offline') return 'Offline';
    if (presence.startsWith('playing:')) return `Playing ${presence.split(':')[1].toUpperCase()}`;
    if (presence.startsWith('lobby:')) return `In Room ${presence.split(':')[1]}`;
    return 'Online';
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-slate-950/95 border-l border-white/10 h-full flex flex-col shadow-2xl animate-drawer-in">
        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('friends')}
              className={`px-3 py-1.5 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                tab === 'friends' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-4 h-4" />
              Friends
              {incomingRequests.length > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-amber-500 text-slate-950 font-bold">
                  {incomingRequests.length}
                </span>
              )}
            </button>
            <button
              onClick={() => setTab('messages')}
              className={`px-3 py-1.5 rounded-xl text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                tab === 'messages' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              <MessageCircle className="w-4 h-4" />
              Messages
              {totalUnread > 0 && (
                <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-rose-500 text-white font-bold">
                  {totalUnread}
                </span>
              )}
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Friends Tab */}
        {tab === 'friends' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {/* Search / Add Friend */}
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Find & Add Friends
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={searchQuery || addUsername}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setAddUsername(e.target.value);
                    }}
                    placeholder="Search username..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white focus:border-indigo-400 outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => addUsername.trim() && sendFriendRequest(addUsername.trim())}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add
                </button>
              </div>

              {searchResults.length > 0 && (
                <div className="rounded-2xl bg-slate-900/90 border border-white/10 divide-y divide-white/5 overflow-hidden">
                  {searchResults.map((u) => (
                    <div key={u.id} className="p-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center text-sm"
                          style={{ backgroundColor: u.avatarColor }}
                        >
                          {u.avatarEmoji}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">{u.displayName}</div>
                          <div className="text-xs text-slate-400">@{u.username}</div>
                        </div>
                      </div>
                      <button
                        onClick={() => sendFriendRequest(u.username)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-300 text-xs font-semibold cursor-pointer"
                      >
                        Add Friend
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Incoming Requests */}
            {incomingRequests.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Incoming Requests ({incomingRequests.length})
                </div>
                <div className="space-y-2">
                  {incomingRequests.map((req) => (
                    <div
                      key={req.friendshipId}
                      className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center"
                          style={{ backgroundColor: req.user.avatarColor }}
                        >
                          {req.user.avatarEmoji}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">{req.user.displayName}</div>
                          <div className="text-xs text-slate-400">@{req.user.username}</div>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          onClick={() => acceptRequest(req.friendshipId)}
                          className="p-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 cursor-pointer"
                          title="Accept"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => removeFriendship(req.friendshipId)}
                          className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 cursor-pointer"
                          title="Decline"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Accepted Friends */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Your Friends ({acceptedFriends.length})
              </div>

              {acceptedFriends.length === 0 ? (
                <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center text-sm text-slate-400">
                  No friends yet! Search your friend's username above to build your squad.
                </div>
              ) : (
                <div className="space-y-2">
                  {acceptedFriends.map((f) => (
                    <div
                      key={f.friendshipId}
                      className="p-3 rounded-2xl bg-slate-900/70 border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-lg"
                            style={{ backgroundColor: f.user.avatarColor }}
                          >
                            {f.user.avatarEmoji}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-950 ${
                              f.online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {f.user.displayName}
                          </div>
                          <div className="text-xs text-slate-400 truncate">
                            {renderPresenceLabel(f.presence)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeRoomCode && f.online && (
                          <button
                            onClick={() => inviteFriendToRoom(f.user.id, f.user.displayName)}
                            className="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-300 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                            title="Invite to current room"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            Invite
                          </button>
                        )}
                        <button
                          onClick={() => {
                            onSelectFriendId(f.user.id);
                            setTab('messages');
                          }}
                          className="relative p-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-300 cursor-pointer"
                          title="Personal Message"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {f.unreadDMs > 0 && (
                            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                              {f.unreadDMs}
                            </span>
                          )}
                        </button>
                        <button
                          onClick={() => removeFriendship(f.friendshipId)}
                          className="p-2 rounded-xl hover:bg-rose-500/20 text-slate-500 hover:text-rose-300 cursor-pointer"
                          title="Remove friend"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {outgoingRequests.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Sent Requests ({outgoingRequests.length})
                </div>
                {outgoingRequests.map((req) => (
                  <div
                    key={req.friendshipId}
                    className="p-2.5 rounded-xl bg-white/5 flex items-center justify-between text-xs text-slate-400"
                  >
                    <span>
                      {req.user.avatarEmoji} {req.user.displayName} (@{req.user.username})
                    </span>
                    <button
                      onClick={() => removeFriendship(req.friendshipId)}
                      className="text-rose-300 hover:underline cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Messages (Personal DMs) Tab */}
        {tab === 'messages' && (
          <div className="flex-1 flex flex-col min-h-0">
            {!activeDMFriend ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Select a Friend to Message
                </div>
                {acceptedFriends.length === 0 ? (
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center text-sm text-slate-400">
                    Add friends first to start private 1-on-1 conversations!
                  </div>
                ) : (
                  acceptedFriends.map((f) => (
                    <button
                      key={f.user.id}
                      onClick={() => onSelectFriendId(f.user.id)}
                      className="w-full p-3 rounded-2xl bg-slate-900/70 hover:bg-slate-800/80 border border-white/10 flex items-center justify-between transition cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <div
                            className="w-10 h-10 rounded-xl flex items-center justify-center text-lg"
                            style={{ backgroundColor: f.user.avatarColor }}
                          >
                            {f.user.avatarEmoji}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-slate-950 ${
                              f.online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">{f.user.displayName}</div>
                          <div className="text-xs text-slate-400">@{f.user.username}</div>
                        </div>
                      </div>
                      {f.unreadDMs > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-xs font-bold">
                          {f.unreadDMs} new
                        </span>
                      )}
                    </button>
                  ))
                )}
              </div>
            ) : (
              <>
                <div className="p-3 border-b border-white/10 flex items-center justify-between bg-slate-900/50">
                  <div className="flex items-center gap-2.5">
                    <button
                      onClick={() => onSelectFriendId(null)}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                    </button>
                    <div
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-sm"
                      style={{ backgroundColor: activeDMFriend.user.avatarColor }}
                    >
                      {activeDMFriend.user.avatarEmoji}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-white">
                        {activeDMFriend.user.displayName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {friendTyping ? (
                          <span className="text-emerald-300 font-semibold animate-pulse">
                            typing...
                          </span>
                        ) : (
                          renderPresenceLabel(activeDMFriend.presence)
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleMuteFriend(activeDMFriend.user.id)}
                      className={`p-2 rounded-xl border transition cursor-pointer ${
                        mutedFriendIds.includes(activeDMFriend.user.id)
                          ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                          : 'bg-slate-800/80 border-white/10 text-slate-300 hover:text-white'
                      }`}
                      title={
                        mutedFriendIds.includes(activeDMFriend.user.id)
                          ? 'Unmute notifications from this friend'
                          : 'Mute notifications from this friend'
                      }
                      aria-label="Toggle friend notification mute"
                    >
                      {mutedFriendIds.includes(activeDMFriend.user.id) ? (
                        <BellOff className="w-4 h-4" />
                      ) : (
                        <Bell className="w-4 h-4" />
                      )}
                    </button>
                    {activeRoomCode && activeDMFriend.online && (
                      <button
                        onClick={() =>
                          inviteFriendToRoom(activeDMFriend.user.id, activeDMFriend.user.displayName)
                        }
                        className="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-300 text-xs font-semibold cursor-pointer"
                      >
                        Invite to Room
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {loadingDMs ? (
                    <div className="text-center text-xs text-slate-400 py-6">Loading messages...</div>
                  ) : messages.length === 0 ? (
                    <div className="text-center text-xs text-slate-400 py-8">
                      No messages yet. Say hi to {activeDMFriend.user.displayName}! 👋
                    </div>
                  ) : (
                    messages.map((m) => {
                      const mine = m.sender_id === currentUser.id;
                      const reactions = m.reactions || [];
                      return (
                        <div key={m.id} className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                          <div
                            className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm ${
                              mine
                                ? 'bg-indigo-600 text-white rounded-br-sm'
                                : 'bg-slate-800 text-slate-100 rounded-bl-sm'
                            }`}
                          >
                            <div className="break-words">{m.content}</div>
                            <div className="text-[10px] opacity-60 mt-1 text-right">
                              {new Date(m.created_at).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>

                          {/* Existing reaction pills + hover/tap quick reactions */}
                          <div className="flex items-center gap-1 mt-1 flex-wrap">
                            {reactions.map((r) => (
                              <button
                                key={`${r.user_id}-${r.emoji}`}
                                type="button"
                                onClick={() => reactToDM(m.id, r.emoji)}
                                className={`px-1.5 py-0.5 rounded-full text-xs border cursor-pointer ${
                                  r.user_id === currentUser.id
                                    ? 'bg-indigo-500/30 border-indigo-400/60'
                                    : 'bg-slate-900 border-white/15'
                                }`}
                              >
                                {r.emoji}
                              </button>
                            ))}
                            <div className="opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex items-center gap-0.5 bg-slate-900/90 border border-white/10 rounded-full px-1.5 py-0.5">
                              {DM_QUICK_REACTIONS.map((em) => (
                                <button
                                  key={em}
                                  type="button"
                                  onClick={() => reactToDM(m.id, em)}
                                  className="text-xs hover:scale-125 transition px-0.5 cursor-pointer"
                                  title={`React ${em}`}
                                >
                                  {em}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={messagesEndRef} />
                </div>

                <form onSubmit={sendDM} className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/10 flex items-center gap-2">
                  <EmojiPickerButton
                    align="left"
                    onSelect={(em) => setDmText((prev) => `${prev}${em}`)}
                  />
                  <input
                    type="text"
                    value={dmText}
                    onChange={(e) => handleDmInputChange(e.target.value)}
                    placeholder={`Message ${activeDMFriend.user.displayName}...`}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-sm text-white focus:border-indigo-400 outline-none"
                  />
                  <button
                    type="submit"
                    className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
