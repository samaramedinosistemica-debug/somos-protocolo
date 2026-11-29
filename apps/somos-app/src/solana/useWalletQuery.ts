import { useCallback, useEffect, useRef, useState } from 'react';
import { WalletRequests } from './walletRequests';
export function useWalletQuery<T>(walletKey: string | null, read: () => Promise<T[]>, enabled: boolean) {
  const requests = useRef(new WalletRequests());
  const [state, setState] = useState<{ key: string | null; data: T[]; loading: boolean; error: string | null }>({ key: null, data: [], loading: false, error: null });
  const refresh = useCallback(async () => {
    const current = requests.current.begin();
    if (!enabled || !walletKey) { setState({ key: walletKey, data: [], loading: false, error: null }); return; }
    setState({ key: walletKey, data: [], loading: true, error: null });
    try {
      const data = await read();
      if (current()) setState({ key: walletKey, data, loading: false, error: null });
    } catch (error) {
      if (current()) setState({ key: walletKey, data: [], loading: false, error: error instanceof Error ? error.message : 'Falha ao consultar a Devnet.' });
    }
  }, [walletKey, read, enabled]);
  useEffect(() => { void refresh(); return () => requests.current.invalidate(); }, [refresh]);
  // Never render previous-wallet data, even before the cleanup effect runs.
  return { data: state.key === walletKey ? state.data : [], loading: state.key === walletKey ? state.loading : Boolean(walletKey && enabled), error: state.key === walletKey ? state.error : null, refresh };
}
