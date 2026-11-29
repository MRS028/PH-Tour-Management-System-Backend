import { z } from "zod";



export const createTourZodSchema = z.object({
    title: z.string(),
    description: z.string().optional(),
    location: z.string().optional(),
    costFrom: z.coerce.number().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    tourType: z.string(), //must needed
    included: z.array(z.string()).optional(),
    excluded: z.array(z.string()).optional(),
    amenities: z.array(z.string()).optional(),
    tourPlan: z.array(z.string()).optional(),
    maxGuest: z.coerce.number().optional(),
    minAge: z.coerce.number().optional(),
    division: z.string(), //must needed
    departureLocation: z.string().optional(),
    arrivalLocation: z.string().optional()
});

export const updateTourZodSchema = z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    location: z.string().optional(),
    costFrom: z.coerce.number().optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    tourType: z.string().optional(),
    division: z.string().optional(),
    included: z.array(z.string()).optional(),
    excluded: z.array(z.string()).optional(),
    amenities: z.array(z.string()).optional(),
    tourPlan: z.array(z.string()).optional(),
    maxGuest: z.coerce.number().optional(),
    minAge: z.coerce.number().optional(),
    departureLocation: z.string().optional(),
    arrivalLocation: z.string().optional(),
    deleteImages: z.array(z.string()).optional()
});

export const createTourTypeZodSchema = z.object({
    name: z.string(),
});