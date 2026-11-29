import React, { useEffect, useState } from 'react';
import { ExternalLink, Lock, LockOpen, Radio } from 'lucide-react';
import { supabase, type AccessLogEvent } from '../../solana/anchorClient';

interface DigitalTwinLockProps {
  deviceId: string;
  latestEvent: AccessLogEvent | null;
  onRealtimeEvent?: (event: AccessLogEvent) => void;
}

export const DigitalTwinLock: React.FC<DigitalTwinLockProps> = ({
  deviceId,
  latestEvent,
  onRealtimeEvent,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [activeEvent, setActiveEvent] = useState<AccessLogEvent | null>(latestEvent);

  const triggerPulse = (event: AccessLogEvent) => {
    setActiveEvent(event);
    setIsOpen(true);
    setCountdown(event.pulse_seconds || 5);
  };

  useEffect(() => {
    if (latestEvent && latestEvent.device_id === deviceId) {
      triggerPulse(latestEvent);
    }
  }, [latestEvent, deviceId]);

  // Listener local (para modo Mock e demo instantânea na mesma sessão)
  useEffect(() => {
    const handleLocal = (e: Event) => {
      const customEvent = e as CustomEvent<AccessLogEvent>;
      if (customEvent.detail?.device_id === deviceId) {
        triggerPulse(customEvent.detail);
      }
    };
    window.addEventListener('somos:lock-opened', handleLocal);
    return () => window.removeEventListener('somos:lock-opened', handleLocal);
  }, [deviceId]);

  // Listener Supabase Realtime (produção / bounty patrocinador)
  useEffect(() => {
    const client = supabase;
    if (!client) return;

    const channel = client
      .channel(`lock-${deviceId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'access_logs',
          filter: `device_id=eq.${deviceId}`,
        },
        (payload) => {
          const row = payload.new as AccessLogEvent;
          triggerPulse(row);
          onRealtimeEvent?.(row);
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, [deviceId, onRealtimeEvent]);

  // Contagem regressiva de 5 segundos do pulso do relé
  useEffect(() => {
    if (!isOpen) return;
    if (countdown <= 0) {
      setIsOpen(false);
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [isOpen, countdown]);

  return (
    <div
      className={`rounded-2xl border p-5 transition-all duration-300 ${
        isOpen
          ? 'border-[#14F195] bg-[#14F195]/10 shadow-lg shadow-[#14F195]/20'
          : 'border-slate-800 bg-[#111827]'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Hardware Digital Twin
          </p>
          <p className="font-mono text-sm font-bold text-white">{deviceId}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-400">
          <Radio className="h-3 w-3 animate-pulse" />
          ONLINE
        </span>
      </div>

      <div className="my-6 flex flex-col items-center justify-center">
        <div
          className={`flex h-24 w-24 items-center justify-center rounded-full border-2 transition-all ${
            isOpen
              ? 'scale-105 border-[#14F195] bg-[#14F195]/20 text-[#14F195]'
              : 'border-slate-700 bg-[#090D16] text-slate-400'
          }`}
        >
          {isOpen ? <LockOpen className="h-11 w-11" /> : <Lock className="h-11 w-11" />}
        </div>

        <p className={`mt-4 text-lg font-extrabold ${isOpen ? 'text-[#14F195]' : 'text-slate-300'}`}>
          {isOpen ? `UNLOCKED (RELAY PULSE: ${countdown}s)` : 'LOCKED — AWAITING ON-CHAIN TX'}
        </p>

        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-[#14F195] transition-all duration-1000"
            style={{ width: isOpen ? `${(countdown / 5) * 100}%` : '0%' }}
          />
        </div>
      </div>

      {activeEvent && (
        <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Last Verified TX</span>
            <a
              href={activeEvent.solscan_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#14F195] hover:underline"
            >
              View Solscan <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <p className="mt-1 truncate font-mono text-slate-300">{activeEvent.tx_sig}</p>
        </div>
      )}
    </div>
  );
};