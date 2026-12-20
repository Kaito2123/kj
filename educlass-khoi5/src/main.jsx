import React from 'react';
import ReactDOM from 'react-dom/client';

if (typeof window !== 'undefined' && typeof import.meta !== 'undefined' && import.meta.env) {
  window.__EDUCLASS_ENV__ = import.meta.env;
}

import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
