-- Setter i gang varslene. Kjøres én gang i SQL-vinduet, etter at appen er lagt ut og 0027 er kjørt.
-- Bytt adressen hvis appen flytter, og kjør fila på nytt. Jobben med samme navn blir da erstattet.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('heim-varsler', '*/5 * * * *', $$select public.send_varsler('https://heim-ruby.vercel.app')$$);
