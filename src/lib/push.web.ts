import type { PushStatus } from './push';

// Notifications go to phones. In a browser there is nothing to register.
export type { PushStatus };
export const pushStatus = async (): Promise<PushStatus> => 'not-a-phone';
export const turnOnPush = async () => {};
export const openPhoneSettings = async () => {};
export const forgetPhone = async () => {};
export const usePush = (_userId: string | undefined) => {};
