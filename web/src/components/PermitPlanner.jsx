import { useState } from 'react';
import { api } from '../api.js';
import { Card, ErrorText, Field, inputClass, Page, PrimaryButton } from './ui.jsx';

const BOROUGHS = { M: 'Manhattan', B: 'Brooklyn', Q: 'Queens', X: 'Bronx', R: 'Staten Island' };

const STATUS_STYLE = {
  ok: 'text-emerald-400',
  'not-required': 'text-emerald-400',
  warning: 'text-amber-400',
  required: 'text-[#00f3ff]',
  missing: 'text-red-400',
  blocked: 'text-red-400',
};

const inThirtyFiveDays = () => new Date(Date.now() + 35 * 86400000).toISOString().slice(0, 10);

export default function PermitPlanner() {
  const [borough, setBorough] = useState('M');
  const [parks, setParks] = useState(null);
  const [parkError, setParkError] = useState('');
  const [form, setForm] = useState({
    eventName: 'Sunset Pop-Up Market',
    parkName: '',
    eventDate: inThirtyFiveDays(),
    expectedAttendance: 150,
    hasAmplifiedSound: true,
    hasTemporaryStructures: false,
    hasVending: true,
    perOccurrence: 1000000,
    aggregate: 2000000,
    cityNamedAdditionalInsured: true,
  });
  const [packet, setPacket] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = (key) => (e) =>
    setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const findParks = async () => {
    setParkError('');
    setParks(null);
    try {
      const data = await api(`/permits/nyc/discover?borough=${borough}`);
      setParks(data.spaces);
    } catch (err) {
      setParkError(`${err.message} You can still type a park name below.`);
    }
  };

  const buildPacket = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { perOccurrence, aggregate, cityNamedAdditionalInsured, ...event } = form;
      setPacket(
        await api('/permits/nyc/permit-packet', {
          method: 'POST',
          body: {
            ...event,
            expectedAttendance: Number(event.expectedAttendance),
            insurance: { perOccurrence: Number(perOccurrence), aggregate: Number(aggregate), cityNamedAdditionalInsured },
          },
        }),
      );
    } catch (err) {
      setError(err.message);
      setPacket(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page title="Permit Planner" subtitle="Check what your NYC park pop-up needs, then file on the city's portal with everything ready.">
      <Card eyebrow="Step 1" title="Find a park">
        <div className="flex gap-2">
          <select aria-label="Borough" value={borough} onChange={(e) => setBorough(e.target.value)} className={inputClass}>
            {Object.entries(BOROUGHS).map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
          <button onClick={findParks} className="px-4 rounded-lg border border-[#00f3ff] text-[#00f3ff] text-sm font-bold whitespace-nowrap">
            Search NYC Open Data
          </button>
        </div>
        <ErrorText>{parkError}</ErrorText>
        {parks && (
          <ul className="mt-4 space-y-2 max-h-48 overflow-auto">
            {parks.length === 0 && <li className="text-sm text-[#b9cacb]">No parks found.</li>}
            {parks.map((p) => (
              <li key={p.locationId ?? p.parkName}>
                <button
                  onClick={() => setForm({ ...form, parkName: p.areaName ? `${p.parkName}: ${p.areaName}` : p.parkName })}
                  className="w-full text-left px-3 py-2 rounded-lg bg-[#0e0e0e] border border-[#3a494b] hover:border-[#00f3ff] text-sm"
                >
                  <span className="text-white font-semibold">{p.parkName}</span>
                  <span className="text-[#b9cacb]">
                    {p.areaName ? ` · ${p.areaName}` : ''} · {p.type ?? 'Area'}{p.acres ? ` · ${p.acres} acres` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card eyebrow="Step 2" title="Your event">
        <form onSubmit={buildPacket} className="space-y-4">
          <Field id="event-name" label="Event name">
            <input id="event-name" required value={form.eventName} onChange={set('eventName')} className={inputClass} />
          </Field>
          <Field id="park-name" label="Park">
            <input id="park-name" value={form.parkName} onChange={set('parkName')} placeholder="Pick an area above or type a park" className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="event-date" label="Date">
              <input id="event-date" type="date" required value={form.eventDate} onChange={set('eventDate')} className={inputClass} />
            </Field>
            <Field id="attendance" label="Expected guests">
              <input id="attendance" type="number" min="1" required value={form.expectedAttendance} onChange={set('expectedAttendance')} className={inputClass} />
            </Field>
          </div>
          <fieldset className="flex flex-wrap gap-4 text-sm">
            {[
              ['hasAmplifiedSound', 'Amplified sound'],
              ['hasTemporaryStructures', 'Tents / stage / generator'],
              ['hasVending', 'Vending or food'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input type="checkbox" checked={form[key]} onChange={set(key)} className="accent-[#00f3ff]" /> {label}
              </label>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-4">
            <Field id="per-occurrence" label="Liability per occurrence ($)">
              <input id="per-occurrence" type="number" value={form.perOccurrence} onChange={set('perOccurrence')} className={inputClass} />
            </Field>
            <Field id="aggregate" label="Aggregate coverage ($)">
              <input id="aggregate" type="number" value={form.aggregate} onChange={set('aggregate')} className={inputClass} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.cityNamedAdditionalInsured} onChange={set('cityNamedAdditionalInsured')} className="accent-[#00f3ff]" />
            City of New York listed as additional insured
          </label>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton type="submit" disabled={loading}>{loading ? 'CHECKING...' : 'BUILD PERMIT PACKET'}</PrimaryButton>
        </form>
      </Card>

      {packet && (
        <Card eyebrow="Step 3" title={packet.status === 'READY_TO_FILE' ? 'Ready to file' : 'Needs attention'}>
          <ul className="space-y-3">
            {packet.checklist.map((c) => (
              <li key={c.id} className="flex justify-between gap-4 text-sm">
                <div>
                  <p className="text-white font-semibold">{c.label}</p>
                  <p className="text-[#b9cacb] text-xs">{c.detail}</p>
                </div>
                <span className={`text-xs font-bold uppercase whitespace-nowrap ${STATUS_STYLE[c.status]}`}>{c.status.replace('-', ' ')}</span>
              </li>
            ))}
          </ul>
          <div className="mt-6 pt-4 border-t border-dashed border-[#3a494b] text-sm space-y-2">
            <p className="text-[#b9cacb]">{packet.nextStep.text}</p>
            <a href={packet.nextStep.links.parksPermits} target="_blank" rel="noreferrer" className="block text-[#00f3ff] hover:underline">NYC Parks permits →</a>
            <a href={packet.nextStep.links.cityEventPermits} target="_blank" rel="noreferrer" className="block text-[#00f3ff] hover:underline">NYC citywide event permits →</a>
          </div>
        </Card>
      )}

      <p className="text-[11px] text-[#b9cacb]/70">
        Planning aid only: rules are simplified and may change. The city decides what your event needs.
      </p>
    </Page>
  );
}
