import { Link } from 'react-router-dom';
import ikone from '../marke.svg';

const marke = [
  ['Audi','audi'], ['BMW','bmw'], ['Citroen','citroen'],
  ['Ford','ford'], ['Hyundai','hyundai'], ['Kia','kia'],
  ['Mazda','mazda'], ['Mercedes','mercedes-benz','mercedes'], ['Nissan','nissan'],
  ['Opel','opel'], ['Peugeot','peugeot'], ['Renault','renault'],
  ['Seat','seat'], ['Škoda','skoda'], ['Toyota','toyota'],
  ['Volvo','volvo'], ['VW','volkswagen']
];

export default function KatalogMarki() {
  return <section className="pocetni-katalog" aria-labelledby="naslov-kataloga">
    <h2 id="naslov-kataloga"><Link to="/marke">Katalog dijelova</Link></h2>
    <div className="izbor-marki">
      {marke.map(([naziv,slug,znak=slug])=>
        <Link key={slug} to={'/marka/'+slug}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><use href={ikone+'#'+znak}/></svg>
          {naziv}
        </Link>)}
      <Link to="/marke" className="sve-marke">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 12h17m-7-7 7 7-7 7"/>
        </svg>
        Sve marke
      </Link>
    </div>
  </section>;
}
