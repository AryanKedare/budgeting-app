import { unwrap } from '@/lib/households';
import { forgetPhone } from '@/lib/push';
import { signOut } from '@/lib/sign-out';
import { supabase } from '@/lib/supabase';

/** What deleting the account would do. `files` have to be removed before it can go. */
export type Ending = {
  deleted: string[];
  handed_over: { name: string; to: string }[];
  files: { bucket: string; path: string }[];
};

export const accountEnding = () => unwrap<Ending>(supabase.rpc('account_ending'));

/**
 * Emails a link for choosing a new password. It leads to the website, also when asked for on a phone.
 * Supabase answers the same whether or not the address has an account, and so should we.
 */
export async function sendPasswordLink(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) throw error;
}

export async function setNewPassword(password: string) {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  // Whoever knew the old password may still be signed in somewhere. The new one works either way.
  await supabase.auth.signOut({ scope: 'others' });
}

/** Proves that it is really them, and not somebody who found the device unlocked. */
async function checkPassword(password: string) {
  const { data } = await supabase.auth.getSession();
  const email = data.session?.user.email;
  if (!email) throw new Error('not_signed_in');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error.code === 'invalid_credentials' ? new Error('wrong_password') : error;
}

export async function changePassword(current: string, next: string) {
  await checkPassword(current);
  await setNewPassword(next);
}

async function removeFiles() {
  for (;;) {
    const { files } = await accountEnding();
    if (files.length === 0) return;
    let removed = 0;
    for (const bucket of new Set(files.map((f) => f.bucket))) {
      const paths = files.filter((f) => f.bucket === bucket).map((f) => f.path);
      removed += (await unwrap<unknown[]>(supabase.storage.from(bucket).remove(paths))).length;
    }
    if (removed === 0) throw new Error('files_left');
  }
}

/** Deletes the signed-in person's account for good. */
export async function deleteAccount(password: string) {
  await checkPassword(password);
  await removeFiles();
  await forgetPhone();
  await unwrap(supabase.rpc('delete_account'));
  await signOut('deleted');
}
