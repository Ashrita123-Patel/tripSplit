import { NextResponse } from 'next/server';
import { z } from 'zod';
import { lookupCuratedCity } from '@/lib/geo/stops';
import { handleApiError } from '@/lib/api/errorHandler';
import { enforceCsrfOrigin } from '@/lib/api/csrf';
import { enforceRateLimit } from '@/lib/api/rateLimit';

const SuggestionSchema = z.object({
  stop_name: z.string().trim().min(1).max(120),
});

export async function POST(req: Request) {
  try {
    enforceCsrfOrigin(req);
    enforceRateLimit(req, 'suggestions', { limit: 30, windowMs: 60_000 });
    const { stop_name } = SuggestionSchema.parse(await req.json());
    const curated = lookupCuratedCity(stop_name);
    const geminiKey = process.env.GEMINI_API_KEY;

    // Optional Gemini API integration — strictly for sightseeing/food suggestions, never money math.
    if (geminiKey && geminiKey.trim().length > 0) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `Give 3 concise places to visit and 3 local foods to try in ${stop_name}. Reply strictly as JSON: {"places":["..."],"foods":["..."]}`,
                    },
                  ],
                },
              ],
            }),
            signal: AbortSignal.timeout(5000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const text: string | undefined =
            data?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            const jsonMatch = text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
              const parsed = JSON.parse(jsonMatch[0]);
              if (Array.isArray(parsed.places) && Array.isArray(parsed.foods)) {
                return NextResponse.json({
                  stop_name,
                  places: parsed.places.slice(0, 3),
                  foods: parsed.foods.slice(0, 3),
                  source: 'gemini',
                });
              }
            }
          }
        }
      } catch {
        // Graceful fallback below if Gemini API fails or hits rate limits
      }
    }

    if (curated) {
      return NextResponse.json({
        stop_name,
        places: curated.places,
        foods: curated.foods,
        source: 'curated',
      });
    }

    return NextResponse.json({
      stop_name,
      places: [
        `${stop_name} Historic Old Quarter`,
        `${stop_name} Local Market & Handicraft Walk`,
        `${stop_name} Sunset Viewpoint`,
      ],
      foods: [
        `Regional Thali / Platter in ${stop_name}`,
        `${stop_name} Street Chaat & Chai`,
        'Local Bakery & Traditional Sweets',
      ],
      source: 'curated',
    });
  } catch (err) {
    return handleApiError(err);
  }
}
