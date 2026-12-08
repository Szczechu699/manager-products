// Rysowanie EAN-13 jako SVG (ten sam wzór kresek co w generatorze etykiet OFI).
const L = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const G = ["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"];
const R = ["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"];
const PAR = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];

export function checkDigit(d12: string) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += +d12[i] * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}

export function isValidEan(ean: string) {
  return /^\d{13}$/.test(ean) && checkDigit(ean) === ean[12];
}

export function eanPattern(ean: string) {
  const p = PAR[+ean[0]];
  let s = "101";
  for (let i = 1; i <= 6; i++) s += (p[i - 1] === "L" ? L : G)[+ean[i]];
  s += "01010";
  for (let i = 7; i <= 12; i++) s += R[+ean[i]];
  return s + "101";
}

export function eanSvg(ean: string, h = 50) {
  if (!isValidEan(ean)) return "";
  const pat = eanPattern(ean);
  let bars = "";
  for (let i = 0; i < pat.length; i++) if (pat[i] === "1") bars += `<rect x="${i + 10}" y="0" width="1" height="${h}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 115 ${h + 12}" width="230"><g fill="#000">${bars}</g><text x="57.5" y="${h + 10}" font-size="9" text-anchor="middle" font-family="monospace">${ean}</text></svg>`;
}
