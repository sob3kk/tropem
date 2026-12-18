// Tropem — the weekly "Dalej szukasz?" e-mail. The only e-mail the site sends.
//
// public.create_checkins() (pg_cron, daily) puts the question under the bell and sets reports.checkin_sent_at.
// This function e-mails the same question to authors who have not had the e-mail yet for that week.
//
// Setup (once, after the site has its own domain):
//   1. Create a Resend account (resend.com), verify the domain, create an API key.
//   2. supabase secrets set RESEND_API_KEY=... MAIL_FROM="Tropem <powiadomienia@twoja-domena.pl>" SITE_URL=https://twoja-domena.pl/
//   3. supabase functions deploy checkin-email
//   4. Supabase dashboard → Integrations → Cron → new job, every day at 9:30, type "Supabase Edge Function", checkin-email.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions by Supabase; never put them anywhere else.

import { createClient } from 'npm:@supabase/supabase-js@2';

const FOUND_TITLE = /^Znalezion/;

Deno.serve(async () => {
  const url = Deno.env.get('SUPABASE_URL')!;
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const resendKey = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('MAIL_FROM');
  const site = (Deno.env.get('SITE_URL') ?? 'https://sob3kk.github.io/tropem/').replace(/\/?$/, '/');
  if (!resendKey || !from) return new Response('RESEND_API_KEY and MAIL_FROM are not set', { status: 500 });

  const sb = createClient(url, key, { auth: { persistSession: false } });
  const { data: due, error } = await sb
    .from('reports')
    .select('id, owner_id, name, kind, checkin_sent_at, checkin_emailed_at')
    .eq('status', 'lost')
    .not('checkin_sent_at', 'is', null)
    .limit(200);
  if (error) return new Response(error.message, { status: 500 });

  let sent = 0;
  for (const r of due ?? []) {
    if (r.checkin_emailed_at && r.checkin_emailed_at >= r.checkin_sent_at) continue;
    const { data: user } = await sb.auth.admin.getUserById(r.owner_id);
    const email = user?.user?.email;
    if (!email) continue;
    const found = r.kind === 'found' || FOUND_TITLE.test(r.name);
    const link = `${site}#/r/${r.id}`;
    const subject = found ? 'Czy zwierzak dalej szuka właściciela?' : `Czy dalej szukasz: ${r.name}?`;
    const html = `
      <p>Dzień dobry!</p>
      <p>${found
        ? 'Twoje ogłoszenie w „Znalezione” jest otwarte od tygodnia. Czy zwierzak dalej czeka na właściciela?'
        : `Ogłoszenie o zaginięciu: <strong>${escapeHtml(r.name)}</strong> jest otwarte od tygodnia. Czy dalej szukasz?`}</p>
      <p><a href="${link}">Otwórz ogłoszenie i odpowiedz</a> — „Dalej szukam” albo „Znalazł się”.</p>
      <p>Bez odpowiedzi w ciągu 3 dni ukryjemy ogłoszenie z mapy i listy. Możesz je potem przywrócić jednym kliknięciem.</p>
      <p style="color:#777;font-size:12px">To jedyny e-mail, jaki wysyła Tropem.</p>`;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: email, subject, html })
    });
    if (!res.ok) continue;
    await sb.from('reports').update({ checkin_emailed_at: new Date().toISOString() }).eq('id', r.id);
    sent++;
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
});

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
