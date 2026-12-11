import { googleCallback } from '../../crm/server/googleOAuth.js'

export const config = { runtime: 'edge' }

export default function handler(req: Request): Promise<Response> {
  return googleCallback(req)
}
