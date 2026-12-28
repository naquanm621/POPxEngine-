import { lazy, Suspense, useState } from 'react';
import GuestCheckIn from './components/GuestCheckIn.jsx';
import PermitPlanner from './components/PermitPlanner.jsx';
import InspectorVault from './components/InspectorVault.jsx';

// The map pulls in mapbox-gl (~1.5 MB), so load it only when opened.
const SpatialTelemetryMap = lazy(() => import('./components/SpatialTelemetryMap.jsx'));

const TABS = [
  { id: 'checkin', label: 'Check-in', Component: GuestCheckIn },
  { id: 'permits', label: 'Permits', Component: PermitPlanner },
  { id: 'vault', label: 'Inspector Vault', Component: InspectorVault },
  { id: 'map', label: 'City Map', Component: SpatialTelemetryMap },
];

export default function App() {
  const [tab, setTab] = useState('checkin');
  const { Component } = TABS.find((t) => t.id === tab);

  return (
    <div className="min-h-screen bg-[#0e0e0e] text-[#e5e2e1] font-['Plus_Jakarta_Sans',sans-serif]">
      <nav className="fixed bottom-0 left-0 right-0 z-[60] flex justify-center gap-1 p-2 bg-[#131313]/95 backdrop-blur-md border-t border-[#3a494b]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition ${
              tab === t.id ? 'bg-[#00f3ff] text-black' : 'text-[#b9cacb] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <Suspense fallback={<p className="p-8 text-center text-sm text-[#b9cacb]">Loading map...</p>}>
        <Component />
      </Suspense>
    </div>
  );
}
