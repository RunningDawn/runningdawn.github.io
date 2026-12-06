// runningdawn localStorage keys; `token` is the forge-api JWT (see AuthProvider).
export const STORAGE_KEYS = {
  token: 'forge_token',
  wowfRoster: 'forgegames_wowf_roster_v1',
  // Guild roster checkbox filters; a browser preference, kept across sign-outs.
  wowfGuildMainsOnly: 'wowf_guild_mains_only',
  wowfGuildMaxOnly: 'wowf_guild_max_only',
} as const
