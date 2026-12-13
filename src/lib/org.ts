import { useParams } from "react-router";
import { useAuth } from "./auth";
import type { Membership } from "./types";

/** The organization selected by the :orgId route parameter, from the user's memberships. */
export function useOrg(): Membership {
  const { orgId } = useParams();
  const { session } = useAuth();
  const m = session?.memberships.find((x) => x.orgId === orgId);
  if (!m) throw new Error("useOrg used outside a valid organization route");
  return m;
}
