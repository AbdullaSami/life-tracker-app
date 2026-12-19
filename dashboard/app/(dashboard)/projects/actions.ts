"use server";

import type { CollectInput, CollectionInput, CollectionPatch, MilestoneInput, MilestonePatch } from "@life/domain";
import { runAction } from "@/lib/actions";
import { collect, createCollection, createMilestone, deleteCollection, deleteMilestone, updateCollection, updateMilestone } from "@/lib/collections";

export async function saveMilestoneAction(projectId: string, id: string | null, input: MilestoneInput | MilestonePatch) {
  return runAction(() => (id ? updateMilestone(id, input) : createMilestone(projectId, input as MilestoneInput)));
}

export async function deleteMilestoneAction(id: string) {
  return runAction(() => deleteMilestone(id));
}

export async function saveCollectionAction(projectId: string, id: string | null, input: CollectionInput | CollectionPatch) {
  return runAction(() => (id ? updateCollection(id, input) : createCollection(projectId, input as CollectionInput)));
}

export async function deleteCollectionAction(id: string) {
  return runAction(() => deleteCollection(id));
}

export async function collectAction(id: string, input: CollectInput) {
  return runAction(() => collect(id, input));
}
