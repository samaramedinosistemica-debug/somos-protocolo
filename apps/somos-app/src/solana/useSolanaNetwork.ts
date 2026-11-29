import { useEffect, useState } from 'react';
import { useConnection } from '@solana/wallet-adapter-react';
import { DEVNET_GENESIS_HASH } from './network';

export type NetworkStatus = 'checking' | 'devnet' | 'wrong-cluster' | 'error';

export function useSolanaNetwork(): NetworkStatus {
  const { connection } = useConnection();
  const [status, setStatus] = useState<NetworkStatus>('checking');

  useEffect(() => {
    let active = true;
    setStatus('checking');
    connection
      .getGenesisHash()
      .then((hash) => {
        if (active) setStatus(hash === DEVNET_GENESIS_HASH ? 'devnet' : 'wrong-cluster');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => {
      active = false;
    };
  }, [connection]);

  return status;
}
