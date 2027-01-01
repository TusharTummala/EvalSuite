
/*
============================================================================
Student Profile Page
============================================================================

Purpose:
  Defines the profile page for displaying and managing the user's
  account information.

Responsibilities:
  - Set the page title to Profile.
  - Render the shared profile form component.

============================================================================
*/

import { ProfileForm } from "@/components/layout/profile-form";

/* Sets the document title for the profile page. */
export const metadata = { title: "Profile" };

/*
 * Renders the profile form used to display and manage account details.
 */
export default function Page() {
  return <ProfileForm />;
}
