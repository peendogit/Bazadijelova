import { useEffect, useRef, useState } from 'react';

// Učitavanje počinje malo prije ulaska kartice u vidljivo područje.
// Čim je kartica viđena, listanje galerije više ne čeka posmatrača.
export default function SlikaRezultata({src, alt, ...ostalo}) {
  const slika = useRef(null);
  const [blizu, prikazi] = useState(() => !('IntersectionObserver' in window));
  useEffect(() => {
    if (blizu) return;
    const io = new IntersectionObserver(([unos]) => {
      if (unos.isIntersecting) prikazi(true);
    }, {rootMargin:'300px 0px'});
    io.observe(slika.current);
    return () => io.disconnect();
  }, [blizu]);
  return <img ref={slika} src={blizu ? src : undefined} alt={blizu ? alt : ''} decoding="async" {...ostalo}/>;
}
