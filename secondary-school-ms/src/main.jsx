import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './contexts/AuthContext';
import { SchoolProvider } from './contexts/SchoolContext';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <SchoolProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </SchoolProvider>
    </BrowserRouter>
  </React.StrictMode>
);
