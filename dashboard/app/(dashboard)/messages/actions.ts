"use server";

import type { ConvertMessageInput, MessagePatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import { convertMessage, markRead, updateMessage } from "@/lib/messages";

export async function markReadAction(id: string) {
  return runAction(() => markRead(id));
}

export async function setMessageStatusAction(id: string, status: MessagePatch["status"]) {
  return runAction(() => updateMessage(id, { status }));
}

export async function convertMessageAction(id: string, input: ConvertMessageInput) {
  return runAction(() => convertMessage(id, input));
}
