import test from "node:test";
import assert from "node:assert/strict";
import { lesLenke, paaNorsk } from "@/lib/epostlenke";

test("lenken for nytt passord leses bare når den er hel og av riktig slag", () => {
  const hel = "#access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer&type=recovery";
  assert.deepEqual(lesLenke(hel), { access_token: "a.b.c", refresh_token: "r1" });
  assert.equal(lesLenke(hel.replace("recovery", "signup")), null);
  assert.equal(lesLenke(hel.replace("&refresh_token=r1", "")), null);
  assert.equal(lesLenke("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"), null);
  assert.equal(lesLenke(""), null);
});

test("feil fra innloggingen vises på norsk", () => {
  assert.match(paaNorsk("email rate limit exceeded"), /Vent en time/);
  assert.match(paaNorsk("For security purposes, you can only request this after 43 seconds."), /Vent et minutt/);
  assert.match(paaNorsk("New password should be different from the old password."), /fra før/);
  assert.match(paaNorsk("Password should be at least 6 characters."), /for enkelt/);
  assert.match(paaNorsk("Auth session missing!"), /for gammel/);
  assert.match(paaNorsk("Email address \"x@example.com\" cannot be used as it is not authorized"), /kan ikke sende/);
  assert.match(paaNorsk("noe helt annet"), /Prøv igjen/);
});
