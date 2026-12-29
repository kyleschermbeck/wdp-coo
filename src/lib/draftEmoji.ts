// The emoji added to a pushed email's subject. The first is the default.
export const DRAFT_EMOJI = ['🌿', '✨', '🍽️', '🧂', '👋', '🎉'] as const

/** Adds the emoji to the end of a subject, unless it already has one. */
export const withEmoji = (subject: string, emoji: string) =>
  /\p{Extended_Pictographic}/u.test(subject) ? subject : `${subject} ${emoji}`
