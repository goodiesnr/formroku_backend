export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

// Uniform 6-digit code (rejection sampling avoids modulo bias).
export const newOtp = () => {
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= 4294800000);
  return String(100000 + (buf[0] % 900000));
};
