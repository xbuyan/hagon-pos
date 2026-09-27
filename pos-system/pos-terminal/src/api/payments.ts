import { api } from "./client";

export interface MpesaSTKRequest {
  phone: string;
  amount_cents: number;
  items: { product_id: string; quantity: number }[];
  discount_cents: number;
  tax_cents: number;
}

export interface MpesaSTKStart {
  transaction_id: string;
  status: "pending";
  message: string;
}

export interface MpesaSTKStatus {
  status: "pending" | "completed" | "failed";
  result_description: string;
  receipt_number: string;
}

export async function startMpesaSTKPush(
  payload: MpesaSTKRequest
): Promise<MpesaSTKStart> {
  const response = await api.post<MpesaSTKStart>("/mpesa/stk", payload);
  return response.data;
}

export async function getMpesaSTKStatus(
  transactionId: string
): Promise<MpesaSTKStatus> {
  const response = await api.get<MpesaSTKStatus>(`/mpesa/stk/${transactionId}`);
  return response.data;
}
