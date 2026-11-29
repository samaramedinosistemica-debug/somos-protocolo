import React, { useMemo } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { WalletModalProvider } from '@solana/wallet-adapter-react-ui';
import { clusterApiUrl } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env;

interface WalletConfigProps {
  children: React.ReactNode;
}

export const WalletConfig: React.FC<WalletConfigProps> = ({ children }) => {
  const endpoint = useMemo(
    () => env.VITE_SOLANA_RPC || clusterApiUrl('devnet'),
    []
  );

  // Wallet Standard detecta Phantom, Solflare, Backpack e Solana Mobile automaticamente
  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
};