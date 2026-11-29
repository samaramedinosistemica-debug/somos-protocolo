import './polyfills';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WalletConfig } from './solana/walletConfig';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <WalletConfig>
      <App />
    </WalletConfig>
  </React.StrictMode>
);