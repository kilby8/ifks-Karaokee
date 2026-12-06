// No 0/O, 1/I/L, so a code read off a TV screen is hard to mistype.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A short code singers type on their phones to join tonight's show. */
export function makeJoinCode(length = 5, random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < length; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
  return code;
}

export function isJoinCode(text: string) {
  return /^[A-Z0-9]{4,8}$/.test(text.trim().toUpperCase());
}
