
import Dexie, { type Table } from "dexie";

export type LandmarkPoint = {
  x: number;
  y: number;
  z: number;
};

export type CapturedFrame = {
  timestampMs: number;
  hands: LandmarkPoint[][];
};

export type SignSample = {
  id?: number;
  label: string;
  capturedAt: string;
  frameCount: number;
  frames: CapturedFrame[];
  videoSaved: false;
  isVerifiedISL?: boolean;
  verifiedBy?: string;
  verificationNotes?: string;
};

class SilentVoiceDatabase extends Dexie {
  samples!: Table<SignSample, number>;

  constructor() {
    super("SilentVoiceDatabase");

    this.version(1).stores({
      samples: "++id, label, capturedAt",
    });
  }
}

export const database = new SilentVoiceDatabase();

export async function saveSample(
  sample: Omit<SignSample, "id">,
): Promise<number> {
  return database.samples.add({
    ...sample,
    isVerifiedISL: sample.isVerifiedISL ?? false,
  });
}

export async function getSamples(): Promise<SignSample[]> {
  return database.samples.orderBy("capturedAt").reverse().toArray();
}

export async function deleteSample(id: number): Promise<void> {
  await database.samples.delete(id);
}

export async function clearSamples(): Promise<void> {
  await database.samples.clear();
}

export async function updateSampleVerification(
  id: number,
  verified: boolean,
  reviewer: string,
  notes = "",
): Promise<void> {
  await database.samples.update(id, {
    isVerifiedISL: verified,
    verifiedBy: verified ? reviewer.trim() : "",
    verificationNotes: notes.trim(),
  });
}
