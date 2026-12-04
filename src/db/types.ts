// Tipos de dominio sin dependencias de servidor (seguro de importar desde componentes cliente).
export type TaskStatus = "todo" | "doing" | "waiting" | "done" | "cancelled";
export type Stage =
  | "identified" | "contacted" | "visit_scheduled" | "visited" | "quote_sent" | "negotiation" | "won" | "lost";
export type Area = "comercial" | "operaciones" | "marca" | "personal" | "mejora";
export type Horizon = "corto" | "mediano" | "largo";
export type InteractionKind = "call" | "whatsapp" | "visit" | "email" | "note";
