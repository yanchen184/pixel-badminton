import { z } from 'zod';

/** Court = a folder of independent PNG layers + manifest (RPG-Maker style). */
export const CourtLayerSchema = z.object({
  name: z.string(),
  asset: z.string(),
  z: z.number().int(),
  enabled: z.boolean(),
});

/** Trapezoid projection anchors (screen-space, in logic px) for the top-down court. */
export const CourtProjectionSchema = z.object({
  farY: z.number(),
  nearY: z.number(),
  farHalf: z.number(),
  nearHalf: z.number(),
  centerX: z.number(),
});
export type CourtProjection = z.infer<typeof CourtProjectionSchema>;

export const CourtManifestSchema = z.object({
  courtId: z.string(),
  scale: z.number().positive(),
  logic: z.object({ width: z.number().int(), height: z.number().int() }),
  playerZ: z.number().int(),
  projection: CourtProjectionSchema.optional(),
  layers: z.array(CourtLayerSchema),
});
export type CourtManifest = z.infer<typeof CourtManifestSchema>;

export async function loadCourt(courtId = 'main', base = '/assets/courts/'): Promise<CourtManifest> {
  const res = await fetch(`${base}${courtId}/manifest.json`);
  if (!res.ok) throw new Error(`court manifest fetch failed: ${res.status}`);
  return CourtManifestSchema.parse(await res.json());
}
