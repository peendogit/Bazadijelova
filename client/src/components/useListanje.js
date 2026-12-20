import { useRef } from 'react';

export default function useListanje(n, pomjeri, naDodir) {
  const pocetak = useRef(null);
  const preskociKlik = useRef(false);
  function pritisni(e) {
    preskociKlik.current = false;
    if (!e.isPrimary) {
      pocetak.current = null;
      return;
    }
    if (n < 2 || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pocetak.current = { x: e.clientX, y: e.clientY };
  }
  function pusti(e) {
    if (!e.isPrimary || !pocetak.current) return;
    const dx = e.clientX - pocetak.current.x;
    const dy = e.clientY - pocetak.current.y;
    pocetak.current = null;
    // Preglednik može preskočiti click odmah nakon brzog prevlačenja.
    if (naDodir && e.pointerType === 'touch' && Math.hypot(dx, dy) < 8) {
      preskociKlik.current = true;
      naDodir();
      return;
    }
    if (Math.abs(dx) < 30 || Math.abs(dx) <= Math.abs(dy)) return;
    preskociKlik.current = true;
    pomjeri(dx < 0 ? 1 : -1);
  }

  return {
    onPointerDown: pritisni,
    onPointerUp: pusti,
    onPointerCancel: () => { pocetak.current = null; },
    onClickCapture: e => {
      if (preskociKlik.current && e.detail) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
