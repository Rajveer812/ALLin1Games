import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Mic, MicOff, PhoneCall, PhoneOff, Radio } from 'lucide-react';
import { Socket } from 'socket.io-client';
import { RoomMember, VoicePeer } from '../types';
import { apiFetch } from '../lib/api';

const FALLBACK_RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

interface VoiceChatBarProps {
  socket: Socket | null;
  currentUserId: number;
  voicePeers: VoicePeer[];
  members: RoomMember[];
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const VoiceChatBar: React.FC<VoiceChatBarProps> = ({
  socket,
  currentUserId,
  voicePeers,
  members,
  onToast,
}) => {
  const [joined, setJoined] = useState(false);
  const [pttMode, setPttMode] = useState(true);
  const [muted, setMuted] = useState(true);
  const [pttActive, setPttActive] = useState(false);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<number, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<number, HTMLAudioElement>>(new Map());
  const rtcConfigRef = useRef<RTCConfiguration>(FALLBACK_RTC_CONFIG);

  const applyMicEnabled = useCallback(
    (enabled: boolean) => {
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getAudioTracks()) {
          track.enabled = enabled;
        }
      }
      setMuted(!enabled);
      socket?.emit('voice_state', { joined: true, muted: !enabled });
    },
    [socket]
  );

  const closePeer = useCallback((uid: number) => {
    const pc = peersRef.current.get(uid);
    if (pc) {
      pc.close();
      peersRef.current.delete(uid);
    }
    const el = audioElsRef.current.get(uid);
    if (el) {
      el.srcObject = null;
      el.remove();
      audioElsRef.current.delete(uid);
    }
  }, []);

  const leaveVoice = useCallback(() => {
    for (const uid of Array.from(peersRef.current.keys())) {
      closePeer(uid);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    setJoined(false);
    setMuted(true);
    setPttActive(false);
    socket?.emit('voice_state', { joined: false, muted: true });
  }, [closePeer, socket]);

  const createPeerConnection = useCallback(
    (remoteUserId: number, initiator: boolean) => {
      if (!socket || !localStreamRef.current) return null;
      if (peersRef.current.has(remoteUserId)) {
        return peersRef.current.get(remoteUserId)!;
      }

      const pc = new RTCPeerConnection(rtcConfigRef.current);
      peersRef.current.set(remoteUserId, pc);

      localStreamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current!);
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          socket.emit('webrtc_signal', {
            targetUserId: remoteUserId,
            signal: { type: 'ice', candidate: ev.candidate },
          });
        }
      };

      pc.ontrack = (ev) => {
        let audio = audioElsRef.current.get(remoteUserId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          document.body.appendChild(audio);
          audioElsRef.current.set(remoteUserId, audio);
        }
        audio.srcObject = ev.streams[0];
        audio.play().catch(() => {});
      };

      if (initiator) {
        pc.createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            socket.emit('webrtc_signal', {
              targetUserId: remoteUserId,
              signal: { type: 'offer', sdp: offer },
            });
          })
          .catch(() => {});
      }

      return pc;
    },
    [socket]
  );

  const joinVoice = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Microphone access is unavailable in this browser context.', 'error');
      return;
    }
    try {
      try {
        const iceRes = await apiFetch<{ iceServers: RTCIceServer[] }>('/api/ice-servers');
        if (iceRes.iceServers?.length) {
          rtcConfigRef.current = { iceServers: iceRes.iceServers };
        }
      } catch {
        rtcConfigRef.current = FALLBACK_RTC_CONFIG;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      localStreamRef.current = stream;
      const startMuted = pttMode;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !startMuted;
      });
      setMuted(startMuted);
      setJoined(true);
      socket?.emit('voice_state', { joined: true, muted: startMuted });

      // Initiate offers to peers already in voice with smaller ID (deterministic tie-break)
      for (const vp of voicePeers) {
        if (vp.userId !== currentUserId && currentUserId < vp.userId) {
          createPeerConnection(vp.userId, true);
        }
      }
      onToast('Joined squad voice channel!', 'success');
    } catch {
      onToast('Could not access microphone. Check browser permissions.', 'error');
    }
  };

  // Sync peer connections whenever voicePeers changes
  useEffect(() => {
    if (!joined) return;
    const activeIds = new Set(voicePeers.map((v) => v.userId));

    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!activeIds.has(existingId)) {
        closePeer(existingId);
      }
    }

    for (const vp of voicePeers) {
      if (vp.userId !== currentUserId && !peersRef.current.has(vp.userId)) {
        if (currentUserId < vp.userId) {
          createPeerConnection(vp.userId, true);
        }
      }
    }
  }, [joined, voicePeers, currentUserId, closePeer, createPeerConnection]);

  // Handle incoming WebRTC signaling
  useEffect(() => {
    if (!socket) return;
    const onSignal = async ({
      fromUserId,
      signal,
    }: {
      fromUserId: number;
      signal: { type: string; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
    }) => {
      if (!joined || !localStreamRef.current) return;
      const pc = createPeerConnection(fromUserId, false);
      if (!pc) return;

      try {
        if (signal.type === 'offer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('webrtc_signal', {
            targetUserId: fromUserId,
            signal: { type: 'answer', sdp: answer },
          });
        } else if (signal.type === 'answer' && signal.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        } else if (signal.type === 'ice' && signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch {
        // Ignore transient ICE timing errors
      }
    };

    socket.on('webrtc_signal', onSignal);
    return () => {
      socket.off('webrtc_signal', onSignal);
    };
  }, [socket, joined, createPeerConnection]);

  // Desktop Spacebar Push-to-Talk listener
  useEffect(() => {
    if (!joined || !pttMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        setPttActive(true);
        applyMicEnabled(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setPttActive(false);
        applyMicEnabled(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [joined, pttMode, applyMicEnabled]);

  useEffect(() => {
    return () => {
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      for (const pc of peersRef.current.values()) pc.close();
      for (const el of audioElsRef.current.values()) el.remove();
    };
  }, []);

  return (
    <div className="flex flex-wrap items-center gap-2 bg-slate-950/60 border border-white/10 rounded-2xl px-3 py-2">
      {!joined ? (
        <button
          type="button"
          onClick={joinVoice}
          className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <PhoneCall className="w-3.5 h-3.5" />
          Join Voice ({voicePeers.length})
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              const nextPtt = !pttMode;
              setPttMode(nextPtt);
              applyMicEnabled(!nextPtt);
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
              pttMode
                ? 'bg-indigo-500/20 border-indigo-400/40 text-indigo-200'
                : 'bg-slate-800 border-white/10 text-slate-300'
            }`}
            title="Switch between Push-to-Talk and Open Mic"
          >
            {pttMode ? 'PTT Mode' : 'Open Mic'}
          </button>

          {pttMode ? (
            <button
              type="button"
              onPointerDown={() => {
                setPttActive(true);
                applyMicEnabled(true);
              }}
              onPointerUp={() => {
                setPttActive(false);
                applyMicEnabled(false);
              }}
              onPointerLeave={() => {
                if (pttActive) {
                  setPttActive(false);
                  applyMicEnabled(false);
                }
              }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 select-none touch-none cursor-pointer transition ${
                pttActive
                  ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 scale-105'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {pttActive ? 'Speaking...' : 'Hold to Talk (Space)'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => applyMicEnabled(muted)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                muted
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-500/30'
                  : 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/40'
              }`}
            >
              {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {muted ? 'Muted' : 'Live'}
            </button>
          )}

          <button
            type="button"
            onClick={leaveVoice}
            className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 cursor-pointer"
            title="Leave Voice"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </>
      )}

      {voicePeers.length > 0 && (
        <div className="flex items-center gap-1 pl-1">
          {voicePeers.map((vp) => {
            const member = members.find((m) => m.userId === vp.userId);
            return (
              <span
                key={vp.userId}
                title={`${member?.displayName || 'Player'} ${vp.muted ? '(Muted)' : '(Speaking)'}`}
                className={`w-6 h-6 rounded-lg text-xs flex items-center justify-center border ${
                  vp.muted
                    ? 'bg-slate-900 border-white/10 opacity-70'
                    : 'bg-emerald-500/30 border-emerald-400 ring-2 ring-emerald-400/40'
                }`}
              >
                {member?.avatarEmoji || '🎙️'}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
