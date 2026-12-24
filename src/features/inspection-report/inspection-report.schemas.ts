import { z } from 'zod';
import { Constants } from '@/lib/supabase/database.types';

const photoSchema = z.object({
  id: z.string(),
  path: z.string(),
  thumbnail_path: z.string().nullable(),
});

const questionSchema = z.object({
  id: z.string(),
  text_ro: z.string(),
  text_en: z.string(),
  answer: z.enum(Constants.public.Enums.inspection_answer).nullable(),
  note: z.string().nullable(),
  photos: z.array(photoSchema),
});

const categorySchema = z.object({
  id: z.string(),
  name_ro: z.string(),
  name_en: z.string(),
  icon: z.string(),
  score: z.number().nullable(),
  questions: z.array(questionSchema),
});

const consentSchema = z.object({
  signed_at: z.string(),
  signer_role: z.string(),
  language: z.string().nullable(),
  signer_name: z.string().nullable(),
  sections: z
    .array(
      z.object({
        title: z.string(),
        text: z.string(),
        check: z.string(),
        accepted: z.boolean(),
      }),
    )
    .nullable(),
});

export const inspectionReportSchema = z.object({
  id: z.string(),
  number: z.number(),
  visited_at: z.string(),
  inspector_name: z.string().nullable(),
  score: z.number().nullable(),
  property: z.object({
    address_text: z.string(),
    city_name: z.string(),
    property_type: z.enum(Constants.public.Enums.listing_property_type),
    area_m2: z.number().nullable(),
    floor: z.number().nullable(),
    building_floors: z.number().nullable(),
    year_built: z.number().nullable(),
  }),
  categories: z.array(categorySchema),
  consent: consentSchema.nullable(),
});
