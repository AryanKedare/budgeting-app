import { randomUUID } from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { unwrap } from '@/lib/households';
import { toForm, type ScannedBill } from '@/lib/scan';
import { supabase } from '@/lib/supabase';
import type { ReadBillResult } from '../../supabase/functions/read-bill/read-bill.ts';

/** Household bills and private ones are kept apart, each with rules of their own. */
const shelves = {
  household: { bucket: 'bills', add: 'add_attachment', remove: 'remove_attachment' },
  personal: { bucket: 'personal-bills', add: 'add_personal_attachment', remove: 'remove_personal_attachment' },
} as const;
export type Shelf = keyof typeof shelves;
const bucketOf = (shelf: Shelf) => supabase.storage.from(shelves[shelf].bucket);

const maxBytes = 10 * 1024 * 1024;
/** Long enough to read small print, small enough to upload on a phone connection. */
const longestSide = 2000;

export type PickedBill = { uri: string; isPdf: boolean };

export async function photographBill(): Promise<PickedBill | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('Allow camera access in your phone settings to photograph bills.');
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
  return result.canceled ? null : { uri: result.assets[0].uri, isPdf: false };
}

export async function pickPhoto(): Promise<PickedBill | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
  return result.canceled ? null : { uri: result.assets[0].uri, isPdf: false };
}

export async function chooseBill(): Promise<PickedBill | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], base64: false });
  if (result.canceled) return null;
  const file = result.assets[0];
  return { uri: file.uri, isPdf: file.mimeType === 'application/pdf' || /\.pdf$/i.test(file.name) };
}

async function shrink(uri: string, base64 = false) {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const scale = longestSide / Math.max(image.width, image.height);
  // Both sides are given because the web version cannot work out a missing one.
  const size = { width: Math.round(image.width * scale), height: Math.round(image.height * scale) };
  const final = scale < 1 ? await ImageManipulator.manipulate(uri).resize(size).renderAsync() : image;
  return final.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64 });
}

/** Reads the items off a photo. The Groq key stays on the server, in the `read-bill` function. */
export async function scanBill(household: string, photo: PickedBill): Promise<ScannedBill> {
  const { base64 } = await shrink(photo.uri, true);
  const result = await unwrap<ReadBillResult>(
    supabase.functions.invoke('read-bill', { body: { household, image: base64 } }),
  );
  if ('error' in result) throw new Error(result.error);
  return toForm(result.bill);
}

/** `owner` is the household's id, or your own for a private expense. */
export async function uploadBill(shelf: Shelf, owner: string, expense: string, bill: PickedBill) {
  const bucket = bucketOf(shelf);
  const uri = bill.isPdf ? bill.uri : (await shrink(bill.uri)).uri;
  const bytes = await (await fetch(uri)).arrayBuffer();
  if (bytes.byteLength > maxBytes) throw new Error('That file is over 10 MB. Try a smaller one.');

  const path = `${owner}/${expense}/${randomUUID()}.${bill.isPdf ? 'pdf' : 'jpg'}`;
  await unwrap(bucket.upload(path, bytes, { contentType: bill.isPdf ? 'application/pdf' : 'image/jpeg' }));
  try {
    await unwrap(supabase.rpc(shelves[shelf].add, { target_expense: expense, file_path: path }));
  } catch (e) {
    await bucket.remove([path]);
    throw e;
  }
}

/** Private links that stop working after an hour. */
export async function billLinks(shelf: Shelf, paths: string[]): Promise<{ path: string; url: string }[]> {
  if (paths.length === 0) return [];
  const links = await unwrap<{ path: string | null; signedUrl: string }[]>(bucketOf(shelf).createSignedUrls(paths, 3600));
  return links.flatMap((l) => (l.path && l.signedUrl ? [{ path: l.path, url: l.signedUrl }] : []));
}

export async function removeBill(shelf: Shelf, path: string) {
  await unwrap(supabase.rpc(shelves[shelf].remove, { file_path: path }));
  await removeBillFiles(shelf, [path]);
}

/** For files whose expense is already gone: one left behind stays as private as it was. */
export async function removeBillFiles(shelf: Shelf, paths: string[]) {
  if (paths.length > 0) await bucketOf(shelf).remove(paths);
}
