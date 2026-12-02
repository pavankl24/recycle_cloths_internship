import { useState } from 'react';
import { GeoError, locateAddress, type LocatedAddress } from '../lib/geo';
import { PinIcon } from './icons';
import { Alert, Button } from './ui';

/**
 * "Use my current location": asks the browser for permission, looks up the
 * address and hands it to the form to pre-fill. The user reviews it before saving.
 */
export function LocateButton({ onLocated }: { onLocated: (a: LocatedAddress) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filled, setFilled] = useState(false);

  async function locate() {
    setBusy(true);
    setError(null);
    try {
      const a = await locateAddress();
      onLocated(a);
      setFilled(true);
    } catch (err) {
      setError(err instanceof GeoError ? err.message : 'Could not get your location.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" icon={<PinIcon size={20} />} onClick={() => void locate()} loading={busy} className="w-full sm:w-auto">
        {busy ? 'Finding your address…' : 'Use my current location'}
      </Button>
      {filled && !error && (
        <p className="text-sm text-forest-700" role="status">
          Address filled from your location. Please check it and add your flat or house number.
        </p>
      )}
      {error && <Alert tone="warning">{error}</Alert>}
    </div>
  );
}
