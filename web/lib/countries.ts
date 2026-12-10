export const countryName = (code: string) => {
  try { return new (Intl as any).DisplayNames(['en'], { type: 'region' }).of(code) ?? code; } catch { return code; }
};
