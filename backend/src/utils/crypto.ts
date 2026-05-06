import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import { appConfig } from '../config/env.js'

function getKey() {
  return createHash('sha256').update(appConfig.apiKeyEncryptionSecret).digest()
}

export function hashToken(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export function encryptSecret(plaintext: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', getKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`
}

export function decryptSecret(payload: string) {
  const [ivBase64, tagBase64, encryptedBase64] = payload.split('.')
  const decipher = createDecipheriv('aes-256-gcm', getKey(), Buffer.from(ivBase64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagBase64, 'base64'))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedBase64, 'base64')),
    decipher.final(),
  ])
  return decrypted.toString('utf8')
}
