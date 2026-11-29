import './polyfills';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { WalletConfig } from './solana/walletConfig';
import './index.css';
import { registerServiceWorker } from './pwa';

// Translation tools must not replace text nodes managed by React or wallet portals.
document.documentElement.setAttribute('translate', 'no');
document.documentElement.classList.add('notranslate');
const translationPolicy = document.createElement('meta');
translationPolicy.name = 'google';
translationPolicy.content = 'notranslate';
document.head.append(translationPolicy);

registerServiceWorker();

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <WalletConfig>
      <App />
    </WalletConfig>
  </React.StrictMode>
);