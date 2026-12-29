import pdfMake from 'pdfmake/build/pdfmake';
import fontovi from 'pdfmake/build/vfs_fonts';

export async function dokument({naziv,kontakt,vozilo,datum,redovi,ukupno,logo}) {
  pdfMake.addVirtualFileSystem(fontovi);
  const naslov={bold:true,fontSize:19,color:'#10365f'};
  const definicija={
    pageSize:'A4',pageMargins:[44,48,44,52],
    defaultStyle:{fontSize:11,color:'#23364a',lineHeight:1.35},
    content:[
      {columns:[{stack:[{text:naziv,...naslov},kontakt]},...(logo?[{image:logo,fit:[100,62],alignment:'right'}]:[])]},
      {text:'Ponuda za popravku',...naslov,margin:[0,28,0,4]},
      {text:datum,color:'#526984'},
      {text:vozilo,bold:true,margin:[0,15,0,14]},
      {layout:'lightHorizontalLines',table:{headerRows:1,widths:['*',54,120],
        body:[['Opis','Kom.', 'Iznos'].map((text,i)=>({text,bold:true,alignment:i?'right':'left'})),
          ...redovi.map(([opis,kom,iznos])=>[opis,{text:String(kom),alignment:'right'},{text:iznos,alignment:'right'}])]}},
      {text:'Ukupno   '+ukupno,alignment:'right',margin:[0,18,0,15],...naslov}
    ]
  };
  return new Promise(resolve=>pdfMake.createPdf(definicija).getBlob(resolve));
}
