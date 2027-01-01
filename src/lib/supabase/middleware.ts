import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { HAR_DATABASE } from "@/lib/oppsett";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Holder innloggings-sesjonen oppdatert og sender uinnloggede til /login.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!HAR_DATABASE) {
    return request.nextUrl.pathname.startsWith("/app") ? NextResponse.redirect(new URL("/login", request.url)) : response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Kun /app/* krever innlogging. Landingsside, artikler, personvern osv.
  // skal være synlige for anonyme besøkende og søkemotor-roboter.
  if (!user && request.nextUrl.pathname.startsWith("/app")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}
