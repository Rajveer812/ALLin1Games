import React from 'react';
import { ShieldCheck, X, Lock, Unlock } from 'lucide-react';
import { FairnessSummary } from '../types';

interface FairnessModalProps {
  open: boolean;
  onClose: () => void;
  fairness: FairnessSummary | null;
}

export const FairnessModal: React.FC<FairnessModalProps> = ({ open, onClose, fairness }) => {
  if (!open || !fairness) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-3xl bg-slate-900 border border-white/15 shadow-2xl overflow-hidden animate-pop-in">
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-emerald-400" />
            <div>
              <h3 className="text-lg font-bold text-white">Fairness & Audit Proof</h3>
              <p className="text-xs text-slate-400">
                All RNG runs strictly on the server with crypto.randomInt & HMAC audit proofs
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <div className="grid gap-3 bg-slate-950/70 p-4 rounded-2xl border border-white/10 text-xs">
            <div>
              <div className="text-slate-400 font-semibold mb-1">Committed Seed Hash (SHA-256)</div>
              <div className="font-mono text-emerald-300 break-all">{fairness.seedHash}</div>
            </div>
            <div>
              <div className="text-slate-400 font-semibold mb-1 flex items-center gap-1.5">
                {fairness.revealed ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 text-emerald-400" /> Revealed Server Seed
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 text-amber-400" /> Server Seed (Reveals when match ends)
                  </>
                )}
              </div>
              <div className="font-mono text-slate-200 break-all">
                {fairness.serverSeed || 'Hidden until match completes so future draws stay secret'}
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Recent Random & Move Ledger ({fairness.totalEvents} total events)
            </div>
            <div className="space-y-1.5">
              {fairness.recentEvents
                .slice()
                .reverse()
                .map((ev) => (
                  <div
                    key={ev.seq}
                    className="p-2.5 rounded-xl bg-slate-950/50 border border-white/5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-indigo-400 font-mono mr-2">#{ev.seq}</span>
                      <span className="font-semibold text-white mr-2">{ev.event}</span>
                      <span className="text-slate-400 truncate">{JSON.stringify(ev.detail)}</span>
                    </div>
                    <span className="font-mono text-[11px] text-emerald-400/80 shrink-0">
                      {ev.proof}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
