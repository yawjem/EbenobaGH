import qrcode from 'qrcode-generator';
/** QR code as an inline SVG string (scales to any size; stays sharp when printed). */
export function qrSvg(text: string): string {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
