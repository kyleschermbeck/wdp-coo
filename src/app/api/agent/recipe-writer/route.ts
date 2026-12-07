import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'

export async function POST(req: NextRequest) {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) {
    return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set. Add it to .env.local to use the recipe writer.' }, { status: 503 })
  }

  const { recipe_name, ingredients } = await req.json()

  if (!ingredients?.trim()) {
    return NextResponse.json({ error: 'Ingredients are required.' }, { status: 400 })
  }

  const client = new Anthropic({ apiKey: key })

  const prompt = `You are a food writer for Weeknight Dinner Party, a premium spice blend brand. Your writing is warm, confident, and approachable — like a friend who happens to cook really well. You make weeknight cooking feel elevated but never intimidating.

Write six sections for the recipe "${recipe_name}" based on these ingredients:

${ingredients}

Return ONLY a JSON object with exactly these six keys (no markdown, no code fences):
{
  "about": "2-3 sentences about what this dish is and what makes it special. Mention the spice blend if relevant.",
  "why": "2-3 sentences on why someone will love this — texture, flavor payoff, weeknight simplicity, crowd-pleaser factor.",
  "steps": "Numbered step-by-step instructions. Be specific with temps, times, and technique. Keep it scannable.",
  "tips": "REQUIRED. 3-5 bullet cooking tips (each line starting with •): technique, doneness cues, shortcuts, what to watch for.",
  "considerations": "REQUIRED. 3-5 bullet considerations (each line starting with •): make-ahead, storage and reheating, substitutions, allergens or dietary swaps, scaling.",
"instagram_caption": "REQUIRED. A ready-to-post Instagram caption in Kyle's voice: first person, opens with a point of view or an observation about the dish (never speed, never 'quick and easy'), 3-5 short lines, ends with a soft save-it prompt. At most one emoji, no em dashes, no hype words (obsessed, game changer, so good), NO hashtags inside the caption.",
  "hashtags": "REQUIRED. Exactly 20 unique hashtags on one line, space separated, each starting with #. Always include #weeknightdinnerparty. Mix broad food tags, niche tags for this exact dish and main ingredient, the occasion or season, and cooking-method tags. No spaces inside a tag.",
  "nutrition": "Estimated nutritional info per serving in a concise format, e.g. Calories: 320 · Protein: 28g · Carbs: 12g · Fat: 18g · Fiber: 3g. Use reasonable estimates based on the ingredients.",
  "keywords": "REQUIRED. Comma-separated list of 8-12 SEO and search keywords, the primary search phrase first, then related and long-tail phrases, e.g. weeknight dinner, easy chicken thighs, spice blend recipe, quick sheet pan meal"
}`

  const message = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1500,
    messages: [{ role: 'user', content: prompt }],
  })

  const text = message.content[0].type === 'text' ? message.content[0].text : ''

  try {
    const parsed = JSON.parse(text)
    return NextResponse.json(parsed)
  } catch {
    return NextResponse.json({ about: text, why: '', steps: '', tips: '', considerations: '', instagram_caption: '', hashtags: '', nutrition: '', keywords: '' })
  }
}
