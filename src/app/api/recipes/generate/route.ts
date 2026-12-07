import { NextRequest } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { getDb } from '@/lib/db'
import type { Client } from '@libsql/client'
import { readFileSync } from 'fs'
import { join } from 'path'

function getApiKey(): string | undefined {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY
  try {
    const content = readFileSync(join(process.cwd(), '.env.local'), 'utf-8')
    const match = content.match(/^ANTHROPIC_API_KEY=(.+)$/m)
    return match?.[1]?.trim()
  } catch { return undefined }
}

interface BlendInfo { name: string; tags: string }

async function getActiveBlends(db: Client): Promise<BlendInfo[]> {
  const rows = (await db.execute({sql: `
    SELECT title, raw FROM shopify_products
    WHERE status = 'active' AND (is_bundle = 0 OR is_bundle IS NULL)
    ORDER BY title
  `, args: []})).rows as unknown as { title: string; raw: string }[]

  return rows.map(r => {
    try {
      const parsed = JSON.parse(r.raw)
      return { name: r.title, tags: parsed.tags ?? '' }
    } catch {
      return { name: r.title, tags: '' }
    }
  })
}

async function getExistingRecipes(db: Client): Promise<string[]> {
  const rows = (await db.execute({sql: `
    SELECT title FROM tasks WHERE project_id = 3 ORDER BY created_at DESC
  `, args: []})).rows as unknown as { title: string }[]
  return rows.map(r => r.title)
}

function buildSystemPrompt(blends: BlendInfo[], existingRecipes: string[]): string {
  const blendList = blends.map(b => `- **${b.name}**: ${b.tags}`).join('\n')
  const recipeList = existingRecipes.length > 0
    ? existingRecipes.map(r => `- ${r}`).join('\n')
    : '(none yet)'

  return `You are the Recipe Lab for Weeknight Dinner Party (WDP), an artisan spice blend brand. Your job is to generate original, weeknight-friendly recipes that feature one (or more) WDP spice blends in a delicious and natural way.

## Brand Voice
- Approachable, warm, confident — not food-snobby
- "Made for weeknights" — dinner on the table in 45 minutes or less is the sweet spot
- "Weeknight Dinner Party" energy: food that feels special but isn't stressful
- Real home cook language — no pretentious technique names
- The spice blend should be the hero, but not forced

## Available WDP Spice Blends
${blendList}

## Existing Recipes (do NOT duplicate these concepts)
${recipeList}

## Output Format
You MUST respond with a single valid JSON object — no markdown fences, no explanation outside the JSON. Structure:

{
  "title": "Catchy, fun recipe title — WDP naming style (wordplay, puns welcome)",
  "about": "2-4 paragraphs in WDP brand voice. What it is, why it works, what makes it special. Conversational, vivid, makes you want to cook it right now. Include a 'Why You'll Love It' or similar hook at the end.",
  "why": "3-5 bullet points (plain text, one per line starting with •). Key reasons this recipe wins: quick, uses pantry staples, crowd-pleaser, etc.",
  "ingredients": "Full ingredient list as a single string. Each ingredient on its own line. Include quantities. List the WDP spice blend prominently.",
  "steps": "Numbered recipe steps as a single string. Each step on its own line (1. ... \\n2. ... etc). Clear, confident, home-cook language. Include timing. IMPORTANT: whenever a step references an ingredient, always include the exact quantity (e.g. '2 tbsp Just Dill With It', '1 pound shrimp', '½ cup olive oil') — never say 'the spice blend', 'the marinade', or 'the remaining ingredients' without specifying the amount.",
  "tips": "REQUIRED. 3-5 bullet tips (each line starting with •) on cooking it well: technique, doneness cues, shortcuts, what to watch for.",
  "considerations": "REQUIRED. 3-5 bullet considerations (each line starting with •) to plan around: make-ahead, storage and reheating, substitutions, allergens or dietary swaps, scaling.",
"instagram_caption": "REQUIRED. A ready-to-post Instagram caption in Kyle's voice: first person, opens with a point of view or an observation about the dish (never speed, never 'quick and easy'), 3-5 short lines, ends with a soft save-it prompt. At most one emoji, no em dashes, no hype words (obsessed, game changer, so good), NO hashtags inside the caption.",
  "hashtags": "REQUIRED. Exactly 20 unique hashtags on one line, space separated, each starting with #. Always include #weeknightdinnerparty. Mix broad food tags, niche tags for this exact dish and main ingredient, the occasion or season, and cooking-method tags. No spaces inside a tag.",
  "nutrition": "Estimated per serving: calories, protein, carbs, fat. Single line.",
  "keywords": "REQUIRED. 8-12 comma-separated SEO keywords, the primary search phrase first (what a home cook would type, e.g. 'easy cheesy sausage balls'), then the spice blend name, main protein or vegetable, cooking method, meal type or occasion, dietary tags if they apply, and 2-3 long-tail phrases. No filler words.",
  "seo_heading": "Optimized H1 blog post heading (50-60 chars). Different from the recipe title — keyword-forward, search-intent driven. E.g. 'Easy 20-Minute Dill Crackers with Weeknight Dinner Party Seasoning'.",
  "seo_excerpt": "2-3 sentence meta description / blog excerpt (140-160 chars). Hook the reader, include the primary keyword naturally, and end with a soft CTA or promise."
}`
}

export async function POST(req: NextRequest) {
  const apiKey = getApiKey()
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'No API key configured' }), { status: 500 })
  }

  const body = await req.json()
  const { blend, protein, dietary, time, health, notes, refineContext } = body

  // Build user prompt from criteria
  const criteriaLines: string[] = []
  if (blend && blend !== 'any') criteriaLines.push(`Featured spice blend: **${blend}**`)
  if (protein) criteriaLines.push(`Main protein or star ingredient: ${protein}`)
  if (dietary?.length) criteriaLines.push(`Dietary considerations: ${dietary.join(', ')}`)
  if (time) criteriaLines.push(`Time constraint: ${time}`)
  if (health) criteriaLines.push(`Health level: ${health}`)
  if (notes) criteriaLines.push(`Additional notes: ${notes}`)

  const criteriaBlock = criteriaLines.length
    ? criteriaLines.join('\n')
    : 'No specific constraints — surprise me with something great!'

  const userMessage = refineContext
    ? `Here is the current recipe:\n\n${refineContext}\n\nPlease refine it based on this feedback: ${notes || 'Make it better — tighten the steps, punch up the title, or improve the flavor story.'}\n\nReturn the full updated recipe as JSON.`
    : `Generate a new recipe with these criteria:\n\n${criteriaBlock}\n\nReturn the complete recipe as a single JSON object.`

  const db = await getDb()
  const activeBlends = await getActiveBlends(db)
  const existingRecipes = await getExistingRecipes(db)

  const client = new Anthropic({ apiKey })

  const stream = await client.messages.stream({
    model: 'claude-sonnet-4-6',
    max_tokens: 4000,
    system: buildSystemPrompt(activeBlends, existingRecipes),
    messages: [{ role: 'user', content: userMessage }],
  })

  const encoder = new TextEncoder()
  const readable = new ReadableStream({
    async start(controller) {
      try {
        for await (const chunk of stream) {
          if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(chunk.delta.text))
          }
        }
      } catch (err) {
        controller.error(err)
      } finally {
        controller.close()
      }
    },
  })

  return new Response(readable, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Transfer-Encoding': 'chunked' },
  })
}
