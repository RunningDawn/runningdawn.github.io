import { useAuth, wowfAccess } from '../../auth/authContext'

// Gate: Running Dawn member holding the WoW: Forever member role. Anyone else who is
// logged in is a `guest`: their own characters, availability and the raids opened to guests.
export function useWowfAccess() {
  const { user, loading, isAuthenticated, login } = useAuth()
  const { member, role, leadership } = wowfAccess(user)
  return {
    loading,
    isAuthenticated,
    member,
    role,
    ok: isAuthenticated && member && role,
    guest: isAuthenticated && !(member && role),
    leadership: isAuthenticated && member && leadership,
    username: user?.username ?? '',
    userId: user?.id ?? null,
    login,
  }
}
