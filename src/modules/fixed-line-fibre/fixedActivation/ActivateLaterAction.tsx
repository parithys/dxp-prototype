import { useEffect, useState } from 'react';
import { Button } from 'dxp-ui';

/**
 * "Activate Later" on the Device Scanning page: the order is not activated now, so it goes the Field Engineer way (installation appointment, the field engineer scans the device) and this page is passed.
 * It records the mode and moves on once the journey has seen it - `goNext` reads the values of the render it belongs to, so it must not be called in the same tick (as Customise Add-ons does).
 */
export function ActivateLaterAction({ setValue, goNext }: { setValue: (field: string, value: unknown) => void; goNext: () => void }) {
  const [going, setGoing] = useState(false);
  useEffect(() => {
    if (!going) return;
    setGoing(false);
    goNext();
    // goNext is recreated each render; `going` is what bounds this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [going]);
  return (
    <Button
      variant="secondary"
      onClick={() => {
        // The regular Home Activation: the Field Engineer mode (installation appointment; the field engineer scans), with nothing scanned here carried along.
        setValue('activationMode', 'field');
        setValue('deviceScan', undefined);
        setGoing(true);
      }}
    >
      Activate Later
    </Button>
  );
}
