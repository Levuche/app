/**
 * Prints a private key made this moment, as Mux gives one: a PEM file in
 * base64. For MUX_SIGNING_KEY in the browser tests, so no key is in the repo.
 */
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pem = privateKey.export({ type: 'pkcs1', format: 'pem' });
console.log(Buffer.from(pem).toString('base64'));
