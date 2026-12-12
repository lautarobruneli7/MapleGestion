export type Ref = { id: number; name: string };
export type Contact = { id: number; clientId: number; name: string; position: string | null; email: string | null; phone: string | null; isDefault: boolean; active: boolean };
export type Client = {
  id: number; type: 'contacto' | 'empresa'; name: string; legalName: string | null; docType: string | null; docNumber: string | null;
  email: string | null; phone: string | null; mobile: string | null; address: string | null; origin: string; sellerId: string | null;
  active: boolean; notes: string | null; createdAt: string; ivaCondition?: number; commissionAgentId?: number | null; paymentMethodId?: number | null; seller?: { id: string; name: string } | null; contacts?: Contact[];
};
export type Product = { id: number; name: string; description: string | null; vatRate: string; vatExempt: boolean; active: boolean };
export type Quote = {
  id: number; quantity: number; currency: 'ARS' | 'USD'; amount: string | null; vatRate: string; vatExempt: boolean;
  validUntil: string | null; notes: string | null; status: string; expired: boolean;
};
export type OpportunityRow = {
  id: number; status: string; createdAt: string; description: string | null; client: Ref; product: Ref;
  responsible: { id: string; name: string } | null; quoteCount: number; price: Quote | null;
};
export type Opportunity = Omit<OpportunityRow, 'price' | 'quoteCount'> & {
  clientId: number; contactId: number | null; productId: number; responsibleId: string | null; reference: string | null; notes: string | null;
  contact: { id: number; name: string; email: string | null } | null; createdBy: { id: string; name: string };
  rejectionReason: Ref | null; sentAt: string | null; approvedAt: string | null; quotes: Quote[]; order: { id: number; status: string } | null;
};
export type Order = {
  id: number; opportunityId: number; quantity: number; currency: string; amount: string; vatRate: string; vatExempt: boolean;
  reference: string | null; status: string; deliveryDate: string | null; priority: boolean; cancelReason: string | null;
  createdAt: string; client: Ref; product: Ref;
};
export type Seller = { id: string; name: string; email: string };
