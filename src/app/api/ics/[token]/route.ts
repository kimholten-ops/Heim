import { createClient } from "@supabase/supabase-js";
import { lagKalender, type FeedRad } from "@/lib/ics";

export async function GET(_req: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data, error } = await supabase.rpc("get_feed_events", { p_token: token });
  if (error) return new Response("Ikke funnet", { status: 404 });

  return new Response(lagKalender((data ?? []) as FeedRad[]), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="heim.ics"',
      "Cache-Control": "no-cache, no-store, must-revalidate",
    },
  });
}
