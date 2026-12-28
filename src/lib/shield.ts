/* Shield colours shared by the client picker and server validation.
   Points unlock colours; the chosen colour is stored on the account
   in Neon so it follows the player and shows on the leaderboard. */
export const SHIELDS = [
  { color: "#141310", at: 0 },
  { color: "#7fb98e", at: 500 },
  { color: "#7aa7c7", at: 1500 },
  { color: "#d48bb0", at: 3000 },
  { color: "#c6f135", at: 4500 },
] as const;

export const DEFAULT_SHIELD = SHIELDS[0].color;

export const shieldUnlockAt = (color: unknown): number | null => {
  if (typeof color !== "string") return null;
  const found = SHIELDS.find(s => s.color === color.toLowerCase());
  return found ? found.at : null;
};

export const cleanShield = (color: unknown): string => {
  if (typeof color !== "string") return DEFAULT_SHIELD;
  const found = SHIELDS.find(s => s.color === color.toLowerCase());
  return found ? found.color : DEFAULT_SHIELD;
};
