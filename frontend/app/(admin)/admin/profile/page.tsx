
/*
============================================================================
Profile Page
============================================================================

Purpose:
  Provides the user profile management page.

Responsibilities:
  - Set the page title metadata.
  - Render the reusable profile form component.

============================================================================
*/

import { ProfileForm } from "@/components/layout/profile-form";

// Defines the page title used by the application metadata.
export const metadata = { title: "Profile" };

/*
 * Renders the profile page.
 *
 * Delegates the profile interface and its associated behavior to
 * the reusable ProfileForm component.
 */
export default function Page() {
  return <ProfileForm />;
}
