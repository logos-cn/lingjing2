import 'fastify'

import type { AuthTokenPayload } from './domain.js'

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthTokenPayload
  }
}
