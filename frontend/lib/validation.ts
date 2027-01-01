
/*
============================================================================
Password Validation Schema
============================================================================

Purpose:
  Defines the shared password validation rule using Zod.

Validation Rules:
  - Requires a string containing at least 8 characters.
  - Limits passwords to a maximum of 128 characters.
  - Requires at least one alphabetic character.
  - Requires at least one numeric digit.

============================================================================
*/

import { z } from "zod";

// Reusable password validation schema for enforcing minimum length,
// maximum length, and basic character composition requirements.
export const passwordRule = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Include at least one letter")
  .regex(/\d/, "Include at least one digit");
