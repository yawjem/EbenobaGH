// QR code generator (qrcode-generator, MIT licence, vendored in ./qrcode.js so nothing extra has to be installed).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const qrcode: any = require('./qrcode');

/** The QR as a grid of dark (true) / light (false) modules. */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => !!q.isDark(r, c)));
}
/** Same QR as an SVG string, for the printable PDF. */
export function qrSvg(text: string): string {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}
