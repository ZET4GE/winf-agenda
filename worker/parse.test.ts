import { describe, expect, it } from "vitest";
import { chatAccess, parseTaskInput, tomorrowAt9, escapeHtml } from "./parse";

const today = "2026-12-04";

describe("parseTaskInput", () => {
  it("sin fecha", () => expect(parseTaskInput("llamar a Juan", today)).toEqual({ title: "llamar a Juan", dueDate: null }));
  it("hoy", () => expect(parseTaskInput("llamar a Juan hoy", today)).toEqual({ title: "llamar a Juan", dueDate: "2026-12-04" }));
  it("mañana / manana", () => {
    expect(parseTaskInput("mandar presupuesto mañana", today)).toEqual({ title: "mandar presupuesto", dueDate: "2026-12-05" });
    expect(parseTaskInput("mandar presupuesto MANANA", today)).toEqual({ title: "mandar presupuesto", dueDate: "2026-12-05" });
  });
  it("mañana cruza fin de año", () => expect(parseTaskInput("x mañana", "2026-12-31")).toEqual({ title: "x", dueDate: "2027-01-01" }));
  it("dd/mm futuro este año", () => expect(parseTaskInput("visita 15/12", today)).toEqual({ title: "visita", dueDate: "2026-12-15" }));
  it("dd/mm pasado va al año siguiente", () => expect(parseTaskInput("visita 3/2", today)).toEqual({ title: "visita", dueDate: "2027-02-03" }));
  it("dd/mm de hoy queda hoy", () => expect(parseTaskInput("visita 04/12", today)).toEqual({ title: "visita", dueDate: "2026-12-04" }));
  it("fecha inválida", () => expect(parseTaskInput("visita 31/02", today)).toHaveProperty("error"));
  it("solo fecha o vacío es error", () => {
    expect(parseTaskInput("hoy", today)).toHaveProperty("error");
    expect(parseTaskInput("   ", today)).toHaveProperty("error");
  });
  it("'hoy' en medio no es fecha", () => expect(parseTaskInput("hoy llamar a Juan", today)).toEqual({ title: "hoy llamar a Juan", dueDate: null }));
});

describe("chatAccess", () => {
  it("permitido", () => expect(chatAccess(123, "123")).toBe("allowed"));
  it("otro chat", () => expect(chatAccess(999, "123")).toBe("denied"));
  it("chat negativo (grupo)", () => expect(chatAccess(-100123, "-100123")).toBe("allowed"));
  it("sin configurar", () => {
    expect(chatAccess(123, undefined)).toBe("unconfigured");
    expect(chatAccess(123, "  ")).toBe("unconfigured");
  });
});

describe("helpers", () => {
  it("tomorrowAt9", () => expect(tomorrowAt9(today).toISOString()).toBe("2026-12-05T12:00:00.000Z"));
  it("escapeHtml", () => expect(escapeHtml("<b>&</b>")).toBe("&lt;b&gt;&amp;&lt;/b&gt;"));
});
