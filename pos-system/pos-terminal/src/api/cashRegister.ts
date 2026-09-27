import { api } from "./client";
import { CashMovement, TillSession } from "@/types";
import { OfflineEngine } from "./offlineEngine";

function terminalParams() {
  return { terminal_id: OfflineEngine.getTerminalId() };
}

export async function getActiveTill(): Promise<TillSession | null> {
  const response = await api.get<{ session: TillSession | null }>("/tills/active", {
    params: terminalParams(),
  });
  return response.data.session;
}

export async function openTill(openingFloatCents: number): Promise<TillSession> {
  const response = await api.post<TillSession>("/tills", {
    ...terminalParams(),
    device_id: OfflineEngine.getDeviceId(),
    opening_float_cents: openingFloatCents,
  });
  return response.data;
}

export async function recordTillMovement(
  type: CashMovement["type"],
  amountCents: number,
  reason: string
): Promise<TillSession> {
  const terminalId = OfflineEngine.getTerminalId();
  const response = await api.post<TillSession>(
    `/tills/${encodeURIComponent(terminalId)}/movements`,
    { movement_type: type, amount_cents: amountCents, reason }
  );
  return response.data;
}

export async function closeTill(
  sessionId: string,
  countedCashCents: number,
  notes: string
): Promise<TillSession> {
  const response = await api.post<TillSession>(`/tills/${sessionId}/close`, {
    counted_cash_cents: countedCashCents,
    notes,
  });
  return response.data;
}
