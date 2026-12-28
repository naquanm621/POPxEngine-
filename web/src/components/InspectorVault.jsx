import { useState } from 'react';
import { api } from '../api.js';
import { Card, ErrorText, Field, inputClass, Page, PrimaryButton } from './ui.jsx';

export default function InspectorVault() {
  const [event, setEvent] = useState({
    eventId: 'POP_NYC_01',
    eventName: 'Sunset Pop-Up Market',
    location: 'Washington Square Park',
    expectedAttendance: 150,
  });
  const [permit, setPermit] = useState({ permitId: '', status: 'UNCONFIRMED' });
  const [binder, setBinder] = useState(null);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');

  const set = (setter, obj, key) => (e) => setter({ ...obj, [key]: e.target.value });

  const signBinder = async (e) => {
    e.preventDefault();
    setError('');
    setCheck(null);
    try {
      const data = await api('/permits/nyc/inspector-vault', {
        method: 'POST',
        body: {
          eventData: { ...event, expectedAttendance: Number(event.expectedAttendance) },
          permits: permit.permitId ? [permit] : [],
        },
      });
      setBinder(data.binder);
    } catch (err) {
      setError(err.message);
    }
  };

  const verify = async (payload) => {
    try {
      setCheck(await api('/permits/nyc/verify-vault', { method: 'POST', body: { payload, signature: binder.signature } }));
    } catch (err) {
      setCheck({ verified: false, message: err.message });
    }
  };

  // Demo: change one number and show the signature no longer matches.
  const tamper = () =>
    verify({ ...binder.payload, event: { ...binder.payload.event, expectedAttendance: binder.payload.event.expectedAttendance + 500 } });

  return (
    <Page
      title="Inspector Vault"
      subtitle="Sign your event's permit details so an inspector can confirm they came from PopEngine and weren't edited."
    >
      <Card eyebrow="Binder" title="Event details">
        <form onSubmit={signBinder} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field id="v-event-id" label="Event ID">
              <input id="v-event-id" required value={event.eventId} onChange={set(setEvent, event, 'eventId')} className={inputClass} />
            </Field>
            <Field id="v-attendance" label="Max occupancy">
              <input id="v-attendance" type="number" value={event.expectedAttendance} onChange={set(setEvent, event, 'expectedAttendance')} className={inputClass} />
            </Field>
          </div>
          <Field id="v-name" label="Event name">
            <input id="v-name" value={event.eventName} onChange={set(setEvent, event, 'eventName')} className={inputClass} />
          </Field>
          <Field id="v-location" label="Location">
            <input id="v-location" value={event.location} onChange={set(setEvent, event, 'location')} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field id="v-permit" label="Permit number (from the city)">
              <input id="v-permit" value={permit.permitId} onChange={set(setPermit, permit, 'permitId')} placeholder="Optional" className={inputClass} />
            </Field>
            <Field id="v-status" label="Permit status">
              <select id="v-status" value={permit.status} onChange={set(setPermit, permit, 'status')} className={inputClass}>
                <option value="UNCONFIRMED">Unconfirmed</option>
                <option value="APPLIED">Applied</option>
                <option value="APPROVED">Approved by the city</option>
              </select>
            </Field>
          </div>
          <ErrorText>{error}</ErrorText>
          <PrimaryButton type="submit">SIGN BINDER</PrimaryButton>
        </form>
      </Card>

      {binder && (
        <Card eyebrow={binder.payload.vaultId} title="Signed binder">
          <pre className="text-[11px] leading-relaxed bg-[#0e0e0e] border border-[#3a494b] rounded-lg p-3 overflow-auto max-h-56 text-[#b9cacb]">
            {JSON.stringify(binder.payload, null, 2)}
          </pre>
          <p className="mt-3 text-xs text-[#b9cacb] break-all">
            <span className="text-[#00f3ff] font-semibold">HMAC-SHA256 signature: </span>
            {binder.signature}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button onClick={() => verify(binder.payload)} className="py-2.5 rounded-lg border border-[#00f3ff] text-[#00f3ff] text-sm font-bold">
              Verify as issued
            </button>
            <button onClick={tamper} className="py-2.5 rounded-lg border border-red-400 text-red-400 text-sm font-bold">
              Tamper: +500 guests
            </button>
          </div>
          {check && (
            <p role="status" className={`mt-4 text-sm font-semibold ${check.verified ? 'text-emerald-400' : 'text-red-400'}`}>
              {check.verified ? '✓ ' : '✗ '}
              {check.message}
            </p>
          )}
        </Card>
      )}

      <p className="text-[11px] text-[#b9cacb]/70">
        The signature proves the binder is unchanged since PopEngine signed it. Permit statuses are recorded as you
        enter them; only the city can confirm an approval.
      </p>
    </Page>
  );
}
