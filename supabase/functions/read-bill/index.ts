// Runs on Supabase, not in the app, so the Groq key never reaches anybody's phone or browser.
import { withSupabase } from 'npm:@supabase/server@1';

import { readBill } from './read-bill.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, { supabase }) =>
    Response.json(
      await readBill(await request.json().catch(() => null), {
        apiKey: Deno.env.get('GROQ_API_KEY'),
        model: Deno.env.get('GROQ_MODEL'),
        allow: async (household) => {
          const { error } = await supabase.rpc('start_bill_scan', { target_household: household });
          return error?.message;
        },
      }),
    ),
  ),
};
