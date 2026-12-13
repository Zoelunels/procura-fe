// Types mirror procura-be API.md (v1). Keep in sync with the backend contract.

export type Role = "admin" | "finance" | "approver" | "requester" | "auditor";
export type ApproverRole = "admin" | "finance" | "approver";
export type RequisitionStatus = "draft" | "submitted" | "approved" | "rejected" | "cancelled" | "ordered";
export type VendorStatus = "pending" | "active" | "suspended";
export type PurchaseOrderStatus = "issued" | "received" | "cancelled";

export interface Page<T> {
  data: T[];
  page: { limit: number; offset: number; total: number };
}

export interface User {
  id: string;
  email: string;
  fullName: string;
}

export interface Membership {
  orgId: string;
  orgName: string;
  slug: string;
  role: Role;
  currency: string;
}

export interface AuthResponse {
  token: string;
  user: User;
  memberships: Membership[];
}

export interface Member {
  userId: string;
  email: string;
  fullName: string;
  role: Role;
  joinedAt: string;
}

export interface Vendor {
  id: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  category: string;
  status: VendorStatus;
  createdAt: string;
  updatedAt: string;
}

export interface VendorPerformance {
  vendorId: string;
  purchaseOrders: number;
  received: number;
  open: number;
  cancelled: number;
  totalSpendCents: number;
  onTime: number;
  onTimeRate: number | null;
  averageQuality: number | null;
  averageLeadTimeDays: number | null;
}

export interface Budget {
  id: string;
  code: string;
  name: string;
  department: string;
  fiscalYear: number;
  amountCents: number;
  reservedCents: number;
  committedCents: number;
  availableCents: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRule {
  level: number;
  minAmountCents: number;
  approverRole: ApproverRole;
}

export interface RequisitionSummary {
  id: string;
  number: string;
  title: string;
  status: RequisitionStatus;
  totalCents: number;
  createdAt: string;
  submittedAt: string | null;
  requesterId: string;
  requesterName: string;
  budgetCode: string;
  vendorName: string | null;
}

export interface RequisitionItem {
  id: string;
  position: number;
  description: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
}

export interface ApprovalStep {
  stepNo: number;
  requiredRole: ApproverRole;
  status: "pending" | "approved" | "rejected" | "skipped";
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  comment: string | null;
}

export interface Requisition {
  id: string;
  number: string;
  title: string;
  justification: string;
  status: RequisitionStatus;
  totalCents: number;
  neededBy: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  decidedAt: string | null;
  requesterId: string;
  requesterName: string;
  budgetId: string;
  budgetCode: string;
  budgetName: string;
  vendorId: string | null;
  vendorName: string | null;
  purchaseOrderId: string | null;
  purchaseOrderNumber: string | null;
  items: RequisitionItem[];
  steps: ApprovalStep[];
  actions: {
    canEdit: boolean;
    canSubmit: boolean;
    canCancel: boolean;
    canDecide: boolean;
    canIssuePurchaseOrder: boolean;
  };
}

export interface RequisitionInput {
  title: string;
  justification: string;
  budgetId: string;
  vendorId: string | null;
  neededBy: string | null;
  items: { description: string; quantity: number; unitPriceCents: number }[];
}

export interface PendingApproval {
  id: string;
  number: string;
  title: string;
  totalCents: number;
  submittedAt: string;
  requesterName: string;
  budgetCode: string;
  stepNo: number;
  requiredRole: ApproverRole;
  totalSteps: number;
}

export interface PurchaseOrderSummary {
  id: string;
  number: string;
  status: PurchaseOrderStatus;
  totalCents: number;
  issuedAt: string;
  expectedDeliveryDate: string;
  receivedAt: string | null;
  vendorName: string;
  requisitionNumber: string;
}

export interface PurchaseOrder extends PurchaseOrderSummary {
  qualityRating: number | null;
  receiptNotes: string | null;
  cancelledAt: string | null;
  requisitionId: string;
  requisitionTitle: string;
  vendorId: string;
  issuedByName: string;
  items: { position: number; description: string; quantity: number; unitPriceCents: number; lineTotalCents: number }[];
}

export interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  data: Record<string, unknown>;
  actorId: string | null;
  actorName: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface Summary {
  requisitionsByStatus: Record<RequisitionStatus, number>;
  openPurchaseOrders: number;
  receivedPurchaseOrders: number;
  totalSpendCents: number;
  totalBudgetCents: number;
  reservedCents: number;
  committedCents: number;
  averageApprovalHours: number | null;
}

export interface VendorSpend {
  vendorId: string;
  vendorName: string;
  purchaseOrders: number;
  spendCents: number;
}

export interface BudgetUtilization {
  budgetId: string;
  code: string;
  name: string;
  department: string;
  fiscalYear: number;
  amountCents: number;
  reservedCents: number;
  committedCents: number;
  availableCents: number;
  utilization: number;
}
