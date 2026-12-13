import type { Role } from "./types";

/**
 * UI-only mirror of the backend permission matrix, used to hide navigation and
 * buttons a role cannot use. The backend re-checks every request; this is not a
 * security boundary.
 */
export type Capability =
  | "members"
  | "manageVendors"
  | "vendorPerformance"
  | "manageBudgets"
  | "manageRules"
  | "createRequisitions"
  | "approve"
  | "purchaseOrders"
  | "managePurchaseOrders"
  | "audit"
  | "reports";

const MATRIX: Record<Role, Capability[]> = {
  admin: ["members", "manageVendors", "vendorPerformance", "manageBudgets", "manageRules", "createRequisitions", "approve", "purchaseOrders", "managePurchaseOrders", "audit", "reports"],
  finance: ["manageVendors", "vendorPerformance", "manageBudgets", "createRequisitions", "approve", "purchaseOrders", "managePurchaseOrders", "reports"],
  approver: ["vendorPerformance", "createRequisitions", "approve", "purchaseOrders", "reports"],
  requester: ["createRequisitions"],
  auditor: ["members", "vendorPerformance", "purchaseOrders", "audit", "reports"],
};

export function has(role: Role | undefined, cap: Capability): boolean {
  return !!role && MATRIX[role].includes(cap);
}

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  finance: "Finance",
  approver: "Approver",
  requester: "Requester",
  auditor: "Auditor",
};
