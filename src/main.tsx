import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/atkinson-hyperlegible-next';
import './index.css';
import { App } from './App';
import { PhoneApp } from './phone/PhoneApp';
import { SimulationProvider } from './SimulationProvider';

const joinCode = new URLSearchParams(location.search).get('join');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {joinCode ? <PhoneApp code={joinCode} /> : (
      <SimulationProvider>
        <App />
      </SimulationProvider>
    )}
  </StrictMode>,
);
