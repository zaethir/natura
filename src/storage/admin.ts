import { ADMIN_SERVER_TOKEN, ADMIN_SESSION_KEY, ADMIN_USERNAME } from '../config/admin'
import { getSessionAccount } from './auth'

export function isDevEnvironment(): boolean {
  return import.meta.env.DEV
}

export function grantAdminSession(): void {
  sessionStorage.setItem(ADMIN_SESSION_KEY, ADMIN_SERVER_TOKEN)
}

export function clearAdminSession(): void {
  sessionStorage.removeItem(ADMIN_SESSION_KEY)
}

/** Admin access requires being logged in as the reserved `admin` account. */
export function isAdminUser(): boolean {
  const account = getSessionAccount()
  return account?.username.toLowerCase() === ADMIN_USERNAME
}

/** The editor writes to disk through the dev server, so it is dev-only by design. */
export function canOpenMapEditor(): boolean {
  return isDevEnvironment() && isAdminUser()
}

export function getAdminAuthHeaders(): Record<string, string> {
  return {
    'x-natura-admin-token': sessionStorage.getItem(ADMIN_SESSION_KEY) ?? ADMIN_SERVER_TOKEN,
  }
}
