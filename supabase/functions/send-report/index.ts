// Runs on Supabase, not in the app, so the keys for Groq and Resend never reach anybody's phone or browser.
import { withSupabase } from 'npm:@supabase/server@1';

import { sendReport } from './report.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, { supabase }) =>
    Response.json(
      await sendReport(await request.json().catch(() => null), {
        aiKey: Deno.env.get('GROQ_API_KEY'),
        aiModel: Deno.env.get('GROQ_MODEL'),
        mailKey: Deno.env.get('RESEND_API_KEY'),
        mailFrom: Deno.env.get('REPORT_FROM'),
        // As the person who asks, so the database decides what they may see.
        ask: async (name, params) => {
          const { data, error } = await supabase.rpc(name, params);
          if (error) throw new Error(error.message);
          return data;
        },
      }),
    ),
  ),
};
