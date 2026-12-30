// Generate the ADMIN_PASSWORD_HASH value for the Curebox admin page.
// Usage: npm run admin:hash -- "a long unique admin password"
import { pbkdf2Sync, randomBytes } from 'node:crypto'

const password = process.argv[2]
if (typeof password !== 'string' || Array.from(password).length < 12) {
  console.error('Usage: npm run admin:hash -- "a password of at least 12 characters"')
  process.exit(1)
}

const iterations = 100_000
const salt = randomBytes(16)
const hash = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
const value = `pbkdf2_sha256$${iterations}$${salt.toString('base64url')}$${hash.toString('base64url')}`

console.log(`ADMIN_PASSWORD_HASH=${value}`)
