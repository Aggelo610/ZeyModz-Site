import { generateKeyPairSync } from 'node:crypto';
const { publicKey, privateKey } = generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
console.log('UPDATE_PUBLIC_KEY=' + publicKey.replaceAll('\n', '\\n'));
console.log('UPDATE_PRIVATE_KEY=' + privateKey.replaceAll('\n', '\\n'));
console.log('Guarde a privada somente no servidor. Fixe a pública no cliente antes de distribuir.');
